import Foundation
import Capacitor
import HealthKit

// Minimal HealthKit bridge for MacroTrackr. Classic Capacitor plugin
// shape: a Swift CAPPlugin subclass that declares only its @objc methods,
// with ALL registration delegated to the CAP_PLUGIN macro in
// HealthKitPlugin.m. Every attempt to declare identifier / jsName /
// pluginMethods in Swift — as `let` properties, computed overrides, or
// init assignments — tripped "overriding declaration" errors on this
// Capacitor-8 pod version, so the Swift side owns no registration surface.
//
// Exposes five methods to JS:
//   - requestPermissions()      → prompts for the exact types we use
//   - getActiveEnergyToday()    → cumulative ActiveEnergyBurned, local-day
//   - getActiveEnergyForDay()   → the same for any local day (YYYY-MM-DD)
//   - getBodyMeasurements()     → weight, body fat %, lean mass per local day
//   - writeNutrition(...)       → up to 4 dietary HKQuantitySamples
//
// All callbacks hop to .main before touching call.resolve/reject so the
// Capacitor plugin call completes on the JS thread's expectations. If the
// device has no HealthKit (iPad with no Health app on some SKUs, simulator
// in rare cases), isHealthDataAvailable() is false and we resolve with an
// explicit { granted: false } rather than throwing.

@objc(HealthKitPlugin)
public class HealthKitPlugin: CAPPlugin {
    // No property or init overrides. All plugin registration (name, JS
    // name, method table) is handled by the CAP_PLUGIN macro in
    // HealthKitPlugin.m. This is the classic Capacitor plugin shape that
    // has worked unchanged across Capacitor 2 through 8 — the moment this
    // class tries to override anything CAPPlugin owns, the installed pod
    // version throws override-keyword errors we can't satisfy without
    // reading the base-class headers for this specific build.

    private let healthStore = HKHealthStore()

    // requestPermissions is a standard CAPPlugin API — the base class
    // ships a stub that rejects with "unimplemented." We override it so
    // Capacitor's generic permissions plumbing (and callers that do
    // `plugin.requestPermissions()`) hit our HealthKit flow instead.
    // Needs `override public` because the base version is public on a
    // public class.
    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["granted": false])
            return
        }

        var readTypes = Set<HKObjectType>()
        for id in [
            HKQuantityTypeIdentifier.activeEnergyBurned,
            .bodyMass,
            .bodyFatPercentage,
            .leanBodyMass,
        ] {
            if let t = HKObjectType.quantityType(forIdentifier: id) {
                readTypes.insert(t)
            }
        }

        var writeTypes = Set<HKSampleType>()
        for id in [
            HKQuantityTypeIdentifier.dietaryEnergyConsumed,
            .dietaryProtein,
            .dietaryCarbohydrates,
            .dietaryFatTotal,
        ] {
            if let t = HKObjectType.quantityType(forIdentifier: id) {
                writeTypes.insert(t)
            }
        }

        healthStore.requestAuthorization(toShare: writeTypes, read: readTypes) { success, error in
            DispatchQueue.main.async {
                if let error = error {
                    call.reject(error.localizedDescription)
                    return
                }
                call.resolve(["granted": success])
            }
        }
    }

    @objc func getActiveEnergyToday(_ call: CAPPluginCall) {
        sumActiveEnergy(call, start: Calendar.current.startOfDay(for: Date()), end: Date())
    }

    // `date` is a local calendar day, "YYYY-MM-DD". Sums from that day's
    // midnight to the next midnight (or now, for today).
    @objc func getActiveEnergyForDay(_ call: CAPPluginCall) {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        guard let raw = call.getString("date"), let day = formatter.date(from: raw) else {
            call.reject("date must be YYYY-MM-DD")
            return
        }
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: day)
        let nextDay = calendar.date(byAdding: .day, value: 1, to: start) ?? start
        sumActiveEnergy(call, start: start, end: min(nextDay, Date()))
    }

    private func sumActiveEnergy(_ call: CAPPluginCall, start: Date, end: Date) {
        guard HKHealthStore.isHealthDataAvailable(),
              let type = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned),
              start < end else {
            call.resolve(["kcal": 0])
            return
        }

        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)

        let query = HKStatisticsQuery(
            quantityType: type,
            quantitySamplePredicate: predicate,
            options: .cumulativeSum
        ) { _, stats, error in
            DispatchQueue.main.async {
                if let error = error {
                    call.reject(error.localizedDescription)
                    return
                }
                let kcal = stats?.sumQuantity()?.doubleValue(for: HKUnit.kilocalorie()) ?? 0
                call.resolve(["kcal": kcal])
            }
        }
        healthStore.execute(query)
    }

    // Weight (kg), body fat (%) and lean body mass (kg) for the last `days`
    // days (default 90), one record per local day holding that day's latest
    // reading of each. Days with no readings are left out. Resolves
    // { records: [{ date: "YYYY-MM-DD", weightKg?, bodyFatPct?, leanMassKg? }] }.
    @objc func getBodyMeasurements(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["records": []])
            return
        }
        let days = max(1, min(call.getInt("days") ?? 90, 365))
        let calendar = Calendar.current
        let start = calendar.date(byAdding: .day, value: -days, to: calendar.startOfDay(for: Date())) ?? Date()

        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"

        // (JS key, type, unit, scale): HealthKit's percent unit is 0...1.
        let specs: [(String, HKQuantityTypeIdentifier, HKUnit, Double)] = [
            ("weightKg", .bodyMass, HKUnit.gramUnit(with: .kilo), 1),
            ("bodyFatPct", .bodyFatPercentage, HKUnit.percent(), 100),
            ("leanMassKg", .leanBodyMass, HKUnit.gramUnit(with: .kilo), 1),
        ]

        var byDay: [String: [String: Double]] = [:]
        let lock = NSLock()
        let group = DispatchGroup()
        let predicate = HKQuery.predicateForSamples(withStart: start, end: Date(), options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: true)

        for (key, id, unit, scale) in specs {
            guard let type = HKQuantityType.quantityType(forIdentifier: id) else { continue }
            group.enter()
            let query = HKSampleQuery(
                sampleType: type,
                predicate: predicate,
                limit: HKObjectQueryNoLimit,
                sortDescriptors: [sort]
            ) { _, samples, _ in
                // Oldest first, so the day's latest reading is written last.
                lock.lock()
                for sample in (samples as? [HKQuantitySample]) ?? [] {
                    let day = formatter.string(from: sample.endDate)
                    byDay[day, default: [:]][key] = sample.quantity.doubleValue(for: unit) * scale
                }
                lock.unlock()
                group.leave()
            }
            healthStore.execute(query)
        }

        group.notify(queue: .main) {
            let records: [[String: Any]] = byDay.keys.sorted().map { day in
                var record: [String: Any] = ["date": day]
                for (k, v) in byDay[day] ?? [:] { record[k] = v }
                return record
            }
            call.resolve(["records": records])
        }
    }

    @objc func writeNutrition(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve()
            return
        }

        let timestamp = call.getDouble("timestamp") ?? Date().timeIntervalSince1970
        let date = Date(timeIntervalSince1970: timestamp)

        var samples: [HKQuantitySample] = []

        // Each entry: (JS key, HK identifier, HK unit). We only create a
        // sample if the JS value is > 0 — passing a zero-valued macro to
        // HealthKit pollutes the Health app with useless entries.
        let fields: [(String, HKQuantityTypeIdentifier, HKUnit)] = [
            ("energyKcal", .dietaryEnergyConsumed, HKUnit.kilocalorie()),
            ("proteinG", .dietaryProtein, HKUnit.gram()),
            ("carbsG", .dietaryCarbohydrates, HKUnit.gram()),
            ("fatG", .dietaryFatTotal, HKUnit.gram()),
        ]

        for (key, id, unit) in fields {
            let value = call.getDouble(key) ?? 0
            if value <= 0 { continue }
            guard let type = HKObjectType.quantityType(forIdentifier: id) else { continue }
            let quantity = HKQuantity(unit: unit, doubleValue: value)
            samples.append(HKQuantitySample(type: type, quantity: quantity, start: date, end: date))
        }

        if samples.isEmpty {
            call.resolve()
            return
        }

        healthStore.save(samples) { success, error in
            DispatchQueue.main.async {
                if let error = error {
                    call.reject(error.localizedDescription)
                    return
                }
                if !success {
                    call.reject("Failed to save nutrition samples")
                    return
                }
                call.resolve()
            }
        }
    }
}
