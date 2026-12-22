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

"docker ps says it can't connect to the daemon. What's wrong?"

Symptom: docker info showed the Client fine, but Server: "failed to connect to the docker API... daemon is running?"
Cause: Docker Desktop (which runs the daemon) wasn't started
Fix: started Docker Desktop
Lesson: docker is only a client; the daemon does the real work. On Linux servers the equivalent check is sudo systemctl status docker.


## Incident 4: Docker daemon not running

**Symptom:**
`docker info` showed the Client section, but Server showed:
"failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine...
check if the daemon is running"

**Investigation:**
The client (the docker command) worked, only the server part failed.

**Cause:**
Docker Desktop wasn't started. On Windows, Docker Desktop runs the Docker
daemon (the background service that actually builds and runs containers).

**Fix:**
Started Docker Desktop and waited for "Engine running". Enabled
"Start Docker Desktop when you sign in".

**Lesson:**
`docker` is only a client that sends instructions to the daemon. No daemon,
no containers. On Linux servers, check with: sudo systemctl status docker

**Interview angle:**
"docker ps says cannot connect to the Docker daemon" → daemon not running,
or the user lacks permission to the docker socket.


## Incident 5: Container failed to start, port already in use

**Symptom:**
docker run printed a container ID, then:
"ports are not available: listen tcp 0.0.0.0:5000: bind: Only one usage of
each socket address is normally permitted"

**Investigation:**
- netstat -ano | findstr :5000 showed a process already LISTENING on 5000
- It was my nodemon backend still running in another terminal
- docker ps -a showed the "backend" container stuck in "Created" status

**Cause:**
Two processes can't listen on the same host port. Docker created the
container but couldn't start it.

**Fix:**
Stopped nodemon (Ctrl + C), removed the failed container (docker rm backend),
ran docker run again.

**Lesson:**
- docker ps only shows running containers; docker ps -a shows all
- A failed run can leave a container behind that blocks the name
- Alternative fix: map a different host port, e.g. -p 5001:5000
  (host:container, only the host side changes)

**Interview angle:**
"Port is already allocated" → find the process (netstat / ss / lsof),
stop it, or change the host port mapping.


## Incident 6: Docker build failures

**Symptoms and causes:**
1. "docker buildx build requires 1 argument"
   → forgot the build context "." at the end of docker build
2. "failed to read dockerfile: open Dockerfile: no such file or directory"
   → the Dockerfile hadn't been created yet in backend/
3. "No output specified with docker-container driver"
   → the active builder was a docker-container buildx builder (left over
     from an old project), which keeps images in its own cache, so they
     don't appear in docker images

**Fix:**
Created backend/Dockerfile and .dockerignore, switched builder with
docker buildx use desktop-linux, ran docker build -t devsecops-backend:v1 .

**Lesson:**
- The "." is the build context: the folder sent to the builder.
  .dockerignore keeps node_modules and .env out of it.
- Check the active builder with docker buildx ls (the * marks it)
- Read errors one at a time; one failed command can contain several problems



## Incident 10: 502 Bad Gateway (backend down)

**Symptom:**
curl -i http://localhost:8080/api/tasks returned "HTTP/1.1 502 Bad Gateway".
The page itself loaded, but tasks showed "Could not load tasks: API returned 502".

**Investigation:**
- docker compose ps: frontend running, backend stopped
- docker compose logs frontend showed an Nginx error like:
  "connect() failed (111: Connection refused) while connecting to upstream"
  or "host not found" for backend

**Cause:**
Nginx (the reverse proxy) was running and could serve the static React
files, but when it forwarded /api requests to the backend, nothing answered.
502 means "the proxy is fine, but the server behind it isn't responding".

**Fix:**
docker compose start backend

**Lesson:**
- 502 = problem BEHIND the proxy (backend down, crashed, wrong port)
- 504 = backend reachable but too slow (timeout)
- 503 = service unavailable (often overloaded or no healthy backends)
- The page loading while the API fails shows the two parts fail separately
- First check: is the upstream service running? Then check the logs of
  both the proxy and the backend

**Interview angle:**
"Users see 502 errors after a deployment. How do you debug?" → check
backend pods/containers are running and healthy, check the proxy's upstream
config (host and port), check backend logs for crashes.


## Incident 11: Backend can't find the database (DNS / wrong service name)

**Symptom:**
Backend container kept exiting (Exited (1) / restarting).
docker compose logs backend:
"MongoDB connection failed: getaddrinfo ENOTFOUND database"

**Investigation:**
- ENOTFOUND means the hostname couldn't be resolved (a DNS failure)
- docker compose exec frontend nslookup mongo → returned an IP address
- docker compose exec frontend nslookup database → "can't find database"

**Cause:**
MONGO_URI pointed to host "database", but the service is named "mongo".
Docker Compose's internal DNS only knows the service names in compose.yaml.

**Fix:**
Changed MONGO_URI back to mongodb://mongo:27017/taskflow,
then docker compose up -d

**Lesson:**
- In Compose (and Kubernetes), services reach each other BY SERVICE NAME,
  resolved by internal DNS, never by localhost
- ENOTFOUND / "no such host" = DNS problem (wrong name, or not on the same
  network). ECONNREFUSED = name resolved but nothing listening on that port
- nslookup from inside a container is a quick way to test DNS

**Interview angle:**
"A service can't reach another service in the cluster" → check the service
name, the namespace, DNS resolution (nslookup), the port, and whether both
are on the same network.


## Incident 12: Nginx won't start (config error)

**Symptom:**
The whole site at http://localhost:8080 was down, not just the API.
docker compose ps showed frontend exited / restarting.
docker compose logs frontend:
"[emerg] host not found in upstream "backnd:5000" in /etc/nginx/conf.d/default.conf"

**Investigation:**
- The log line pointed straight at the file and the bad hostname
- Compared with Incident 10: there Nginx was running and only /api failed;
  here Nginx couldn't start at all

**Cause:**
Typo in nginx.conf: "backnd" instead of "backend". Nginx resolves upstream
hostnames when it starts; if one can't be resolved, it refuses to start.

**Fix:**
Corrected the hostname, rebuilt with docker compose up -d --build

**Lesson:**
- A config error in the entry point takes down EVERYTHING behind it
- Test Nginx config before applying: nginx -t
  (e.g. docker compose exec frontend nginx -t)
- In CI/CD, validate configs automatically before deploying
- [emerg] in Nginx logs = fatal startup error; read the file and line it
  names

**Interview angle:**
"After a config change the whole site is down" → check the proxy/ingress
logs, validate the config (nginx -t), roll back the last change.


## Incident 13: Data lost after docker compose down -v

**Symptom:**
After docker compose down and up, tasks were still there.
After docker compose down -v and up, all tasks were gone.

**Investigation:**
docker volume ls before: showed the mongo-data volume
(named like devsecops_pipeline_mongo-data).
After down -v: the volume was gone.

**Cause:**
- Container filesystems are temporary. The database files live in the
  named volume mongo-data, which is why data survived a normal down/up.
- The -v flag deletes volumes too, which deleted the database files.

**Fix:**
No recovery possible without a backup; added tasks again.
(Prevention: back up volumes, e.g. with mongodump, before destructive
commands.)

**Lesson:**
- docker compose down = removes containers and network, KEEPS volumes
- docker compose down -v = also DELETES volumes and all data in them
- Stateful services (databases) need persistent storage and backups
- Kubernetes equivalent: PersistentVolumes and PersistentVolumeClaims;
  deleting a PVC can delete the data

**Interview angle:**
"How do you make sure container data survives restarts?" → volumes
(Docker) / PersistentVolumes (Kubernetes), plus regular backups. Never run
destructive commands on production data without a backup.


## Incident 14: Pushed an empty CI workflow file

**Symptom:**
Committed and pushed .github/workflows/ci.yml, but the pipeline didn't
run properly; the file on GitHub was empty.

**Investigation:**
The VS Code tab showed a white dot (unsaved changes). git status after
saving showed the file as modified, so the earlier commit had the empty
version.

**Cause:**
Git commits what is saved on disk, not what is open in the editor.
The code was pasted but never saved.

**Fix:**
Saved the file (Ctrl + S), committed and pushed again.

**Lesson:**
- Unsaved editor changes are invisible to Git
- Check git diff --staged before committing to see exactly what goes in
- Enabled File → Auto Save in VS Code