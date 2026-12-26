/* Global Theme & Public Gateway Config — Zero Secrets Stored Here */
window.UOK_PORTAL_CONFIG = Object.freeze({
  apiBaseUrl: "https://uok-journal-checker-api.uok-physplan.workers.dev",
  requestHeaderName: "X-Requested-With",
  requestHeaderValue: "UOK-Journal-Checker",
  portalVersion: "2.0",
  institutionAr: "جامعة الكوفة — كلية التخطيط العمراني",
  portalTitleAr: "بوابة فحص رصانة المجلات العلمية",
  domain: "jor.physplan.com"
});

if (typeof tailwind !== "undefined") {
  tailwind.config = {
    theme: {
      extend: {
        fontFamily: {
          sans: ["Cairo", "sans-serif"],
          cairo: ["Cairo", "sans-serif"]
        },
        colors: {
          primary: {
            50: "#f0f9ff",
            100: "#e0f2fe",
            200: "#bae6fd",
            500: "#0284c7",
            600: "#0369a1",
            700: "#075985",
            800: "#0c4a6e",
            900: "#082f49"
          },
          accent: {
            500: "#d97706",
            600: "#b45309"
          }
        }
      }
    }
  };
}
