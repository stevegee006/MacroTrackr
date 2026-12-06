export interface TutorialStep {
  id: string;
  title: string;
  body: string;
  /** null = centered modal with no spotlight */
  targetKey: string | null;
  placement: 'top' | 'bottom' | 'left' | 'right' | 'center';
  /** If set, navigate to this route before showing the step */
  route?: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  // ── Welcome ──
  {
    id: 'welcome',
    title: 'Welcome to MacroTrackr!',
    body: "Let\u2019s take a quick tour of everything you can do. It\u2019ll only take a minute!",
    targetKey: null,
    placement: 'center',
    route: '/dashboard',
  },

  // ── Dashboard ──
  {
    id: 'macro-rings',
    title: 'Your Daily Progress',
    body: 'The rings fill as you eat: calories outside, then protein, carbs and fat. The middle shows calories left for the day. Tap the rings, or a macro under them, for a per-food breakdown.',
    targetKey: 'macro-rings',
    placement: 'bottom',
  },

  // ── Tracking food ──
  {
    id: 'track',
    title: 'Track From Anywhere',
    body: 'Tap Track to log food from any screen. Search, or pick Scan, Label, AI, Manual or Quick. Your recent foods are one tap away: the + logs your usual serving, and Undo takes it back. Hold Track to jump straight to the barcode camera.',
    targetKey: 'track-button',
    placement: 'top',
    route: '/dashboard',
  },
  {
    id: 'add-flow',
    title: 'Adjusting a Serving',
    body: 'Tap a food’s name instead of the + to set servings or grams, pick the meal, and see what it adds to your day before you commit. Star it to keep it in Favorites.',
    targetKey: null,
    placement: 'center',
  },

  // ── Days ──
  {
    id: 'week-strip',
    title: 'Pick a Day',
    body: 'Tap a day to see its rings and food. The dot under each day shows how it went: green on target, amber close, red over, grey under. Swipe for earlier weeks, or tap the calendar for the whole month. Tracking logs to the day you pick.',
    targetKey: 'week-strip',
    placement: 'bottom',
    route: '/dashboard',
  },
  {
    id: 'log-entries',
    title: 'Your Food, by Meal',
    body: 'Food is grouped by meal with a calorie total for each. Tap an item to change servings, meal or date, or to delete it. Swipe left to delete; Undo brings it back.',
    targetKey: 'log-entries',
    placement: 'top',
    route: '/dashboard',
  },

  // ── Trends ──
  {
    id: 'trends',
    title: 'Track Your Trends',
    body: 'Nutrition shows your calories against target and which macros you hit, over 7, 30 or 90 days. Body charts your weight, body fat and measurements, including readings from Apple Health on iPhone. Your measurement log and progress photos live under the Body charts.',
    targetKey: 'trends-tabs',
    placement: 'bottom',
    route: '/trends',
  },

  // ── Plans ──
  {
    id: 'macro-plan',
    title: 'Your Plans',
    body: 'Your active plan sets your daily targets. Make a new plan by hand or with AI, and build meal plans by hand, with AI or from Mealie. AI uses your own OpenAI, Anthropic or Gemini key: add it in Profile \u2192 Settings.',
    targetKey: 'macro-plan-header',
    placement: 'bottom',
    route: '/plans',
  },

  // ── Profile ──
  {
    id: 'profile-settings',
    title: 'About You',
    body: 'Set your height, age, sex and activity level here; they shape AI plans. Your goal comes from your active plan, and your weight from your latest weigh-in. Tap Log weight to add one.',
    targetKey: 'profile-about',
    placement: 'bottom',
    route: '/profile',
  },
  {
    id: 'settings',
    title: 'Settings',
    body: 'The gear opens Settings: security, AI keys, units, dark mode, Mealie, export and this tour.',
    targetKey: 'profile-settings-link',
    placement: 'bottom',
    route: '/profile',
  },

  // ── Sharing ──
  {
    id: 'sharing',
    title: 'Share Your Progress',
    body: 'Tap the share icon on your macro rings to generate a high-res image of your daily progress \u2014 complete with your rings, fiber and sugar, and your streak. Share it with friends or save it!',
    targetKey: 'macro-rings',
    placement: 'bottom',
    route: '/dashboard',
  },

  // ── Finish ──
  {
    id: 'finish',
    title: "You\u2019re All Set!",
    body: 'Start tracking your nutrition! You can restart this tutorial anytime from Profile \u2192 Settings.',
    targetKey: null,
    placement: 'center',
  },
];
