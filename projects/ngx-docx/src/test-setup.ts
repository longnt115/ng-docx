// Loaded before every spec file (angular.json, test target, `setupFiles`).
//
// zone.js is loaded so that a suite CAN choose zone-based change detection with
// `provideZoneChangeDetection()`. Loading it decides nothing by itself: every suite sets its mode
// with an explicit provider, because the TestBed default differs between Angular majors (zone-based
// when zone.js is loaded in 21, zoneless always in 22).
import 'zone.js';
