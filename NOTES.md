Incident note for NOTES.md
Symptom: app crashed; uri parameter must be a string, got "undefined"
Investigation: dotenv reported injected env (1) but the file had 2 lines
Cause: line 2 had no variable name (MONGO_URI= missing)
Fix: added MONGO_URI= and the database name
Lesson: "undefined" config usually means a missing or misnamed environment variable. Check how many variables were actually loaded.

## Incident 2: Frontend can't load tasks (CORS)

**Symptom:**
The page showed "Could not load tasks: Failed to fetch".
Browser console showed: "Access to fetch at 'http://localhost:5000/api/tasks'
from origin 'http://localhost:5173' has been blocked by CORS policy:
No 'Access-Control-Allow-Origin' header is present on the requested resource."

**Investigation:**
- curl -i http://localhost:5000/api/tasks worked fine (200 OK with data),
  so the backend itself was running and healthy.
- Network tab showed the request reached the server, but the browser
  refused to give the response to the page.

**Cause:**
The frontend (port 5173) and backend (port 5000) are different origins.
Browsers block cross-origin requests unless the server sends the
Access-Control-Allow-Origin header. I had commented out app.use(cors()),
so the header wasn't sent.

**Fix:**
Re-enabled app.use(cors()). curl -i now shows the header
Access-Control-Allow-Origin: *

**Lesson:**
- CORS is enforced by the BROWSER, not the server. curl doesn't check
  CORS, which is why curl worked while the browser failed.
- "Works in curl, fails in browser" usually points to CORS.
- In production, allow only the real frontend domain, not * (any site).
- Behind Nginx (Phase 5), frontend and API share one domain, so CORS
  isn't needed at all.


## Incident 3: curl not working in the VS Code terminal

**Symptom:**
curl -i http://localhost:5000/api/tasks asked "Supply values for the
following parameters: Uri:" instead of returning a response.

**Investigation:**
The prompt started with "PS E:\..." meaning the terminal was PowerShell,
not Git Bash.

**Cause:**
In PowerShell, "curl" is an alias for Invoke-WebRequest, a different
command that doesn't understand the -i flag.

**Fix:**
Switched the terminal to Git Bash and set it as the default profile.
(Alternative: use curl.exe in PowerShell.)

**Lesson:**
The same command can behave differently in different shells. Always check
which shell you're in. Scripts written for Bash may break in PowerShell.