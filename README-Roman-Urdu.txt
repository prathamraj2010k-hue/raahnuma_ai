RAAHNUMA AI — SIMPLE SETUP GUIDE (Roman Urdu)
================================================

1) KYA CHAHIYE?
- Node.js 18.17 ya us se naya (recommended: current Node.js LTS).
- Internet connection.
- Groq API key (AI explanation ke liye).
- Google API key, Google billing ya Google Routes API ki zaroorat NAHI.

2) DEPENDENCIES INSTALL KARNI HAIN?
Is project mein koi npm package dependency nahi. Node.js ke built-in modules aur built-in fetch use hote hain.
Project folder mein PowerShell khol kar:
    npm install
Ye command package metadata/lockfile setup kar sakti hai; koi third-party runtime package required nahi.
Agar npm install par kuch install na ho, ye normal hai.

3) .env FILE BANAO
PowerShell:
    Copy-Item .env.example .env

Phir .env ko VS Code/Notepad mein kholo aur:
    PORT=8787
    GROQ_API_KEY=apni_groq_key_yahan
    GROQ_MODEL=llama-3.3-70b-versatile

GROQ_API_KEY Groq Console se milti hai:
    https://console.groq.com/keys

API key ko HTML, GitHub, screenshot ya chat mein paste NAHI karna.
.env file .gitignore mein ignored hai. .env.example mein real key nahi hoti.

4) PROJECT RUN KARO
    npm start
Ya:
    node server.js

Browser mein:
    http://localhost:8787

5) TESTS
Doosri PowerShell window mein:
    npm test
Ya:
    node --test

6) MAP / ROUTING KAAM KAISE KARTA HAI?
- OpenStreetMap: map data aur public map tiles.
- Leaflet: browser mein interactive map.
- Nominatim: place-name ko coordinates mein convert karta hai.
- OSRM: road route, distance, estimated duration aur alternatives.
- Browser Geolocation: GPS location, sirf user ke button dabane par permission maangta hai.
- Groq: route facts ki explanation. Groq ko route/ETA invent karne ki permission nahi.

7) VEHICLES KI IMPORTANT HAQEEQAT
Is starter build ka public OSRM endpoint sirf car/driving profile ke liye use hota hai.
Motorcycle, bus, coach, truck aur bicycle options UI mein maujood hain, lekin unke accurate route profiles is public endpoint se available nahi. App un ke liye car route ko chupke se substitute nahi karti.
Un vehicles ko real support dene ke liye compatible routing engine aur vehicle-specific map profiles / transit timetable data host ya source karna hoga.
Truck ke liye height, weight, length, axle aur road restrictions ka data lazmi hai.
Bus ke liye transit timetable/GTFS data chahiye.

8) LIVE TRAFFIC?
Is build mein live traffic, live weather, live closures ya incident verification nahi hai.
OSRM ka duration route-engine estimate hai; live traffic ETA nahi.
Demo UI in cheezon ko real-time keh kar present nahi karti.

9) PUBLIC SERVICE LIMITS
OpenStreetMap tile, Nominatim geocoding aur OSRM public demo services community/public endpoints hain. In par heavy production traffic, guaranteed uptime ya unlimited requests assume na karein.
- Nominatim policy: https://operations.osmfoundation.org/policies/nominatim/
- OSM tile usage policy: https://operations.osmfoundation.org/policies/tiles/
- OSRM: https://project-osrm.org/
Production scale par self-hosting ya suitable provider ki policy follow karein.
OpenStreetMap attribution map par visible rehni chahiye.

10) DEPLOYMENT
Node.js server ko Node-compatible hosting par deploy karein. Hosting ke Environment Variables mein:
    PORT (hosting agar provide kare to usay override na karein)
    GROQ_API_KEY
    GROQ_MODEL
.env ko hosting par upload karna zaroori nahi; dashboard mein env variables set karein.
HTTPS enable karein. Browser GPS aam tor par localhost ya secure HTTPS origin par hi available hota hai.
Public demo APIs production SLA nahi detin.

11) PROJECT FILES
server.js                 Node backend + route/geocode/AI endpoints
public/index.html         Responsive web UI + Leaflet map
server.test.js            Basic automated behavior tests
.env.example              Safe environment template
.gitignore                Secret/build exclusions
package.json              Start/dev/test scripts
README-Roman-Urdu.txt     Ye guide

NOTE:
Ye fresh rebuild hai, original previous HTML ke exact pixel-level design/assets ka byte-for-byte clone nahi. Favicon ko embedded SVG icon rakha gaya hai. Purane project ka exact original design source available na hone ki wajah se exact visual preservation verify nahi ho sakti.
