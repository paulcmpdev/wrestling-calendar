// Wrestling Tournament Schedule 2026-27
// Edit this file to update the baseline events. Each event will auto-deploy via GitHub → Vercel.
// This is the offline fallback the app always has available — if the live
// tournaments API is unreachable, the page still renders this list.
//
// This is a PUBLIC schedule of known CMP/PTC tournament dates. It intentionally
// contains no family-specific attendance status (confirmed/tentative/not
// attending) and no notes identifying which family members or age divisions
// are attending. That information lives on the separate, role-based Family
// Attendance page (/family) — see the "Family Attendance" link on the site.
//
// maps/gcal links are generated dynamically from venue/addr at render time,
// so leave addr "" when the exact address is not actually known (no directions
// are shown for those events).

const EVENTS = [
  {
    "type": "event",
    "d": "2026-11-15",
    "name": "WAR Zone",
    "club": "PTC",
    "venue": "Bremen High School",
    "addr": "",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-11-22",
    "name": "WAR Zone",
    "club": "PTC",
    "venue": "East Coweta High School",
    "addr": "",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-11-28",
    "name": "Hammer",
    "club": "Both",
    "venue": "Parkview High School",
    "addr": "",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-12-05",
    "name": "Life U Kid Open",
    "club": "CMP",
    "venue": "Life University",
    "addr": "1269 Barclay Cir, Marietta, GA 30060",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-12-06",
    "name": "WAR Zone",
    "club": "PTC",
    "venue": "Harris County High School",
    "addr": "8281 GA Hwy 116, Hamilton, GA 31811",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-12-12",
    "name": "Iron Tiger Rumble",
    "club": "CMP",
    "venue": "Darlington School",
    "addr": "1014 Cave Spring Rd SW, Rome, GA 30161",
    "note": ""
  },
  {
    "type": "event",
    "d": "2026-12-13",
    "name": "WAR Zone",
    "club": "PTC",
    "venue": "East Coweta High School",
    "addr": "400 Hwy 154, Sharpsburg, GA 30277",
    "note": ""
  },
  {
    "type": "break",
    "label": "Dec 19–27",
    "text": "Holiday Break — No Tournaments"
  },
  {
    "type": "event",
    "d": "2027-01-02",
    "name": "Goldmine Classic",
    "club": "PTC",
    "venue": "Lumpkin County High School",
    "addr": "2001 Indian Dr, Dahlonega, GA 30533",
    "note": ""
  },
  {
    "type": "event",
    "d": "2027-01-09",
    "name": "Van Epps Memorial",
    "club": "PTC",
    "venue": "Cambridge High School",
    "addr": "2845 Bethany Bend, Milton, GA 30004",
    "note": ""
  },
  {
    "type": "break",
    "label": "Jan 16–17",
    "text": "Off Weekend"
  },
  {
    "type": "event",
    "d": "2027-01-23",
    "name": "Hammer",
    "club": "PTC",
    "venue": "Legacy Center",
    "addr": "Dublin, GA",
    "note": "Venue per flyer only; exact street address not published."
  },
  {
    "type": "event",
    "d": "2027-01-24",
    "name": "State Duals (ES Club Division)",
    "club": "Both",
    "venue": "Southern Pines Indoor Sports Complex",
    "addr": "575 Southern Pines Rd, Dublin, GA 31021",
    "note": "Session 2 weigh-ins open at 10:45 AM. Wrestling starts after Session 1 ends."
  },
  {
    "type": "event",
    "d": "2027-01-31",
    "name": "Warzone",
    "club": "PTC",
    "venue": "East Coweta High School",
    "addr": "400 Hwy 154, Sharpsburg, GA 30277",
    "note": ""
  },
  {
    "type": "event",
    "d": "2027-02-07",
    "name": "Beginner Bash",
    "club": "PTC",
    "venue": "Woodstock High School",
    "addr": "",
    "note": ""
  },
  {
    "type": "event",
    "d": "2027-02-20",
    "name": "State Qualifier",
    "club": "PTC",
    "venue": "Rockmart (unconfirmed)",
    "addr": "",
    "note": "Flyer indicates Rockmart; location not yet confirmed."
  },
  {
    "type": "event",
    "d": "2027-02-28",
    "name": "Georgia Kids State Championship",
    "club": "Both",
    "venue": "The Arena at Southlake",
    "addr": "1300 Southlake Cir, Morrow, GA 30260",
    "note": ""
  }
];
