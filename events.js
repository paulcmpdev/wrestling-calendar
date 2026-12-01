// Wrestling Tournament Schedule 2026-27
// Edit this file to update events. Each event will auto-deploy via GitHub → Vercel.

const EVENTS = [
  {
    "type": "event",
    "d": "2026-12-05",
    "label": "Dec 5",
    "day": "Saturday",
    "name": "Life U Kid Open",
    "club": "CMP",
    "status": "planned",
    "venue": "Life University",
    "addr": "1269 Barclay Cir, Marietta, GA 30060",
    "note": "",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Life+U+Kid+Open&dates=20261205%2F20261206&location=Life+University%2C+1269+Barclay+Cir%2C+Marietta%2C+GA+30060&details=Club%3A+CMP%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D1269%2BBarclay%2BCir%252C%2BMarietta%252C%2BGA%2B30060&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=1269+Barclay+Cir%2C+Marietta%2C+GA+30060"
  },
  {
    "type": "event",
    "d": "2026-12-12",
    "label": "Dec 12",
    "day": "Saturday",
    "name": "Iron Tiger Rumble",
    "club": "CMP",
    "status": "planned",
    "venue": "Darlington School",
    "addr": "1014 Cave Spring Rd SW, Rome, GA 30161",
    "note": "",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Iron+Tiger+Rumble&dates=20261212%2F20261213&location=Darlington+School%2C+1014+Cave+Spring+Rd+SW%2C+Rome%2C+GA+30161&details=Club%3A+CMP%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D1014%2BCave%2BSpring%2BRd%2BSW%252C%2BRome%252C%2BGA%2B30161&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=1014+Cave+Spring+Rd+SW%2C+Rome%2C+GA+30161"
  },
  {
    "type": "break",
    "label": "Dec 19\u201327",
    "text": "Holiday Break \u2014 No Tournaments"
  },
  {
    "type": "event",
    "d": "2027-01-02",
    "label": "Jan 2",
    "day": "Saturday",
    "name": "Goldmine Classic",
    "club": "PTC",
    "status": "planned",
    "venue": "Lumpkin County High School",
    "addr": "2001 Indian Dr, Dahlonega, GA 30533",
    "note": "",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Goldmine+Classic&dates=20270102%2F20270103&location=Lumpkin+County+High+School%2C+2001+Indian+Dr%2C+Dahlonega%2C+GA+30533&details=Club%3A+PTC%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D2001%2BIndian%2BDr%252C%2BDahlonega%252C%2BGA%2B30533&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=2001+Indian+Dr%2C+Dahlonega%2C+GA+30533"
  },
  {
    "type": "event",
    "d": "2027-01-09",
    "label": "Jan 9",
    "day": "Saturday",
    "name": "Van Epps Memorial",
    "club": "PTC",
    "status": "planned",
    "venue": "Cambridge High School",
    "addr": "2845 Bethany Bend, Milton, GA 30004",
    "note": "",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Van+Epps+Memorial&dates=20270109%2F20270110&location=Cambridge+High+School%2C+2845+Bethany+Bend%2C+Milton%2C+GA+30004&details=Club%3A+PTC%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D2845%2BBethany%2BBend%252C%2BMilton%252C%2BGA%2B30004&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=2845+Bethany+Bend%2C+Milton%2C+GA+30004"
  },
  {
    "type": "break",
    "label": "Jan 16\u201317",
    "text": "Off Weekend"
  },
  {
    "type": "event",
    "d": "2027-01-24",
    "label": "Jan 24",
    "day": "Sunday",
    "name": "State Duals (ES Club Division)",
    "club": "PTC",
    "status": "tentative",
    "venue": "Southern Pines Indoor Sports Complex",
    "addr": "575 Southern Pines Rd, Dublin, GA 31021",
    "note": "Session 2 weigh-ins open at 10:45 AM. Wrestling starts after Session 1 ends.",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+State+Duals+%28ES+Club+Division%29&dates=20270124%2F20270125&location=Southern+Pines+Indoor+Sports+Complex%2C+575+Southern+Pines+Rd%2C+Dublin%2C+GA+31021&details=Club%3A+PTC%0ASession+2+weigh-ins+open+at+10%3A45+AM.+Wrestling+starts+after+Session+1+ends.%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D575%2BSouthern%2BPines%2BRd%252C%2BDublin%252C%2BGA%2B31021&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=575+Southern+Pines+Rd%2C+Dublin%2C+GA+31021"
  },
  {
    "type": "event",
    "d": "2027-01-31",
    "label": "Jan 31",
    "day": "Sunday",
    "name": "Warzone",
    "club": "PTC",
    "status": "planned",
    "venue": "East Coweta High School",
    "addr": "400 Hwy 154, Sharpsburg, GA 30277",
    "note": "",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Warzone&dates=20270131%2F20270201&location=East+Coweta+High+School%2C+400+Hwy+154%2C+Sharpsburg%2C+GA+30277&details=Club%3A+PTC%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D400%2BHwy%2B154%252C%2BSharpsburg%252C%2BGA%2B30277&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=400+Hwy+154%2C+Sharpsburg%2C+GA+30277"
  },
  {
    "type": "break",
    "label": "Feb 6\u201314",
    "text": "Off Weekends"
  },
  {
    "type": "event",
    "d": "2027-02-20",
    "label": "Feb 20",
    "day": "Saturday",
    "name": "State Qualifier",
    "club": "PTC",
    "status": "planned",
    "venue": "Qualifier location TBD",
    "addr": "Georgia",
    "note": "Must finish Top 4 to qualify for Kids State. Location confirmed closer to date.",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+State+Qualifier&dates=20270220%2F20270221&location=Qualifier+location+TBD%2C+Georgia&details=Club%3A+PTC%0AMust+finish+Top+4+to+qualify+for+Kids+State.+Location+confirmed+closer+to+date.%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3DGeorgia&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=Georgia"
  },
  {
    "type": "event",
    "d": "2027-02-28",
    "label": "Feb 28",
    "day": "Sunday",
    "name": "Georgia Kids State Championship",
    "club": "Both",
    "status": "tentative",
    "venue": "The Arena at Southlake",
    "addr": "1300 Southlake Cir, Morrow, GA 30260",
    "note": "8U wrestles Sunday. Only if he qualifies on Feb 20.",
    "gcal": "https://calendar.google.com/calendar/r/eventedit?text=Wrestling%3A+Georgia+Kids+State+Championship&dates=20270228%2F20270301&location=The+Arena+at+Southlake%2C+1300+Southlake+Cir%2C+Morrow%2C+GA+30260&details=Club%3A+Both%0A8U+wrestles+Sunday.+Only+if+he+qualifies+on+Feb+20.%0ADirections%3A+https%3A%2F%2Fwww.google.com%2Fmaps%2Fsearch%2F%3Fapi%3D1%26query%3D1300%2BSouthlake%2BCir%252C%2BMorrow%252C%2BGA%2B30260&sf=true&output=xml",
    "maps": "https://www.google.com/maps/search/?api=1&query=1300+Southlake+Cir%2C+Morrow%2C+GA+30260"
  }
];
