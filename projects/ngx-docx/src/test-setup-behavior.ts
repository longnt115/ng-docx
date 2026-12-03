// Loaded before every behavior-tier spec (angular.json project `ng-test-behavior`, `setupFiles`).
//
// zone.js is deliberately NOT loaded here. With zone.js loaded, this runner replaces jsdom's
// MutationObserver with a wrapper that has no `observe` method, and the real engine throws when it
// attaches (`TypeError: l.observe is not a function`, measured 2026-12-02). So the behavior tier runs
// zoneless only; the zone-based mode against the real engine is covered by the browser probe
// (ticket "Adapter component: bridge behavior").
export {};
