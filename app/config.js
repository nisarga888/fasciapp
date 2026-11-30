// FasciApp configuration. The publishable key is public by design; RLS protects the data.
window.FASCIAPP_CONFIG = {
  // Feature switches. messaging:false hides Message buttons + Inbox and stops all message traffic (code kept).
  FEATURES: { messaging: true, },
  LEARN_TITLE: "Fascia Lab",   // heading of the study zone
  LEARN_LABEL: "Lab",          // short tab label
  VAPID_PUBLIC: "BPFvqLagbwOcbsyzYEdVoh5nbdYgLL5k4ietNEM0S1R-e3TN-umqSKFvA9KRPmvWDgPfqRbnEEJZvV_6T5aSPuE",
  SUPABASE_URL: "https://smgccthvratixddwfhmu.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_CEZeH1MF1tHwQynmF-jOUA_ta6i-OR8"
};
