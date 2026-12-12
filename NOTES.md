Incident note for NOTES.md
Symptom: app crashed; uri parameter must be a string, got "undefined"
Investigation: dotenv reported injected env (1) but the file had 2 lines
Cause: line 2 had no variable name (MONGO_URI= missing)
Fix: added MONGO_URI= and the database name
Lesson: "undefined" config usually means a missing or misnamed environment variable. Check how many variables were actually loaded.