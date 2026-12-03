# Third-party data in the Expo app

| Data | File | Source | Licence |
|---|---|---|---|
| German Gemeinden (AGS, name, Bundesland, coordinates, population; status 31.12.2024) | `apps/expo/assets/data/gemeinden-de.json` (built by `apps/expo/scripts/build-gemeinden.mjs`) | Statistisches Bundesamt (Destatis), Gemeindeverzeichnis-Informationssystem GV-ISys, "Gemeindeverzeichnis – Auszug" | [Datenlizenz Deutschland – Namensnennung – Version 2.0](https://www.govdata.de/dl-de/by-2-0) |

Required attribution text (shown in the Heimatort onboarding step and under Profil → Mein Ort & Interessen):
"Ortsdaten: © Statistisches Bundesamt (Destatis), 2025, Datenlizenz Deutschland – Namensnennung – Version 2.0".
The names were shortened (official status suffixes such as ", Stadt" removed) and coordinates rounded to 4 decimals.
