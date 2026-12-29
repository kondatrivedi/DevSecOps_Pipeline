## Incident 1:

**Symptom:**
app crashed; uri parameter must be a string, got "undefined"
**Investigation:**

dotenv reported injected env (1) but the file had 2 lines

**Cause:**
line 2 had no variable name (MONGO_URI= missing)
**Fix:**
added MONGO_URI= and the database name
**Lesson:** 
"undefined" config usually means a missing or misnamed environment variable. Check how many variables were actually loaded.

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


## Incident 15: CI failed on a backend syntax error

**Symptom:** Pipeline turned red. The backend job failed at "Check syntax"
with "SyntaxError: Unexpected end of input". The frontend job still passed.

**Cause:** A missing closing bracket in server.js.

**Fix:** Restored the bracket and pushed; pipeline green again.

**Lesson:**
- CI catches broken code before deployment, on a clean machine
- Jobs are independent and run in parallel, so one failing doesn't stop
  the other (unless configured with "needs")
- Read the failing STEP first, then the error line in its logs


## Incident 16: CI failed on a broken React import

**Symptom:** Frontend job failed at "Build React app":
'Could not resolve "./Missing" from "src/App.jsx"'

**Cause:** Imported a file that doesn't exist.

**Lesson:** Without CI, this would only show up when someone opened the
page. Build steps catch errors early ("shift left").


## Incident 17: Workflow didn't run (YAML indentation)

**Symptom:** The Actions tab showed the workflow as invalid / failed
immediately, with an error like "Invalid workflow file" and the line number.
No job steps ran.

**Cause:** Wrong indentation. YAML uses indentation to define structure, so
one misaligned line changes the meaning of the whole file.

**Lesson:**
- YAML errors fail before anything runs; check the line number given
- The VS Code YAML extension highlights these before pushing
- Same risk in Kubernetes manifests, Compose files and Helm charts


## Incident 18: npm ci failed (lockfile out of sync)

**Symptom:** "Install dependencies" failed:
"npm ci can only install packages when your package.json and
package-lock.json are in sync... Missing: lodash from lock file"

**Cause:** package.json listed lodash but package-lock.json didn't.

**Fix:** Removed lodash (npm uninstall lodash) so both files matched.
In real work: run npm install locally and commit BOTH files.

**Lesson:**
- npm ci is strict by design: it installs exactly what the lockfile says,
  and fails if the files disagree, instead of silently changing versions
- This guarantees CI, Docker builds and production get identical
  dependencies
- Always commit package.json and package-lock.json together

**Interview angle:** "npm install vs npm ci?" → npm install can update the
lockfile; npm ci is a clean, exact, reproducible install for CI.


## Incident 19: Docker Hub login failed in CI

**Symptom:**
"Log in to Docker Hub" step failed: "Error: Username and password required".
The build and push step was skipped.

**Investigation:**
The workflow referenced secrets.DOCKERHUB_USERNAME and
secrets.DOCKERHUB_TOKEN, but the login action received empty values.
Checked Settings → Secrets and variables → Actions.

**Cause:**
The secrets weren't available to the workflow under those exact names
[edit: not created yet / created as Variables / name typo / environment secret].
GitHub replaces a missing secret with an empty string instead of failing.

**Fix:**
Created repository secrets DOCKERHUB_USERNAME and DOCKERHUB_TOKEN with exact
names, then used "Re-run all jobs".

**Lesson:**
- Missing secrets fail silently as empty strings, so errors show up later
  as "required" or "unauthorized"
- Secret names are case-sensitive and must match exactly
- Repository secrets vs environment secrets vs variables are different things
- Kubernetes has the same trap: a pod referencing a missing Secret key


## Incident 20: Frontend image missing from Docker Hub

**Symptom:**
Pipeline was green, but Docker Hub showed only devsecops-backend.
No devsecops-frontend repository.

**Investigation:**
Checked ci.yml: the frontend job had no "Log in to Docker Hub" and
"Build and push Docker image" steps. Only the backend job had been updated.

**Cause:**
The new push steps were added to the backend job only. The frontend job
still built the image locally on the runner and then discarded it.

**Fix:**
Added both steps to the frontend job with context: frontend and
devsecops-frontend tags.

**Lesson:**
- A green pipeline only means "no step failed", not "everything I wanted
  happened". Verify the actual result (the registry, the deployment)
- When changing one job, check every job that needs the same change
- Later improvement: a reusable workflow or matrix build avoids
  duplicating steps across jobs



  Interview answer you can now give

"For human access I'd use IAM Identity Center with roles, so engineers get temporary credentials through SSO instead of long-lived IAM users. For machines I'd use IAM roles: instance profiles for EC2 and OIDC federation for GitHub Actions. IAM users with access keys are a last resort."



## Incident 22: SSH "Permission denied (publickey)"

**Symptom:**
Network fixed (server fingerprint shown), but login failed with
"Permission denied (publickey)".

**Investigation:**
The server was reachable, so the problem was authentication. I had
created/downloaded a key pair again with the same name and overwritten
the original .pem file.

**Cause:**
AWS installs the public key on the instance only at launch. The instance
expected the ORIGINAL key; my file now held a NEW key it didn't know.
Private keys can't be re-downloaded from AWS.

**Fix:**
Deleted unused key pairs, terminated the empty instance, launched a new
one with the existing key pair that matches my current .pem file.

**Lesson:**
- Treat a downloaded .pem like a password: back it up, never overwrite
- A new key pair with the same name is still a different key
- On a server with data you can't just relaunch: recover access through
  EC2 Instance Connect or Session Manager and add a new public key to
  ~/.ssh/authorized_keys


  ## Incident 23: Website unreachable, HTTP blocked by the security group

**Symptom:**
The browser kept loading for a long time, then showed
"ERR_CONNECTION_TIMED_OUT" / "This site can't be reached... took too long".

**Investigation:**
- docker compose ps on the server: all containers Up, the app was fine
- curl -i http://localhost on the server itself worked
- Security group devsecops-sg had no inbound rule for port 80

**Cause:**
The security group is AWS's firewall in front of the instance. With no
rule allowing port 80, AWS silently DROPPED the incoming packets. The
browser received no answer at all, so it waited until it timed out.

**Fix:**
Added back: HTTP, port 80, source 0.0.0.0/0.

**Lesson:**
- Works on the server (curl localhost) but not from outside = something
  between the user and the server: security group, NACL, route table,
  OS firewall
- Security groups drop silently → slow timeout
- Same pattern as Incident 21 (SSH timeout) and the Atlas IP block in Lab 1

**Interview angle:**
"The app works on the server but users can't reach it" → test from
inside first (curl localhost), then check the security group, NACL,
routes and public IP.


## Incident 24: Connection refused, Nginx container stopped

**Symptom:**
The browser failed INSTANTLY with "ERR_CONNECTION_REFUSED".

**Investigation:**
- docker compose ps: frontend container stopped
- Security group still allowed port 80

**Cause:**
The packets passed the security group and reached the server, but no
process was listening on port 80. The server's OS immediately replied
"nothing here" (a TCP reset), so the browser failed at once.

**Fix:**
docker compose start frontend

**Lesson:**
The speed of the failure tells you where it is:
- Timeout (slow) = packets dropped on the way → network/firewall
- Connection refused (instant) = reached the machine, nothing listening
  on that port → the service is down or on a different port
- 502 = the proxy is up, the service behind it isn't

**Interview angle:**
"What's the difference between connection timed out and connection
refused?" → timeout = no response (blocked/dropped); refused = host
reachable but no process listening on the port.


## Incident 25: 502 Bad Gateway in production, backend stopped

**Symptom:**
The page loaded, but tasks failed to load.
curl -i http://localhost/api/tasks → HTTP/1.1 502 Bad Gateway

**Investigation:**
- docker compose ps: backend stopped, frontend (Nginx) running
- docker compose logs frontend: Nginx couldn't connect to the upstream
  backend:5000

**Cause:**
Nginx served the static React page fine, but /api requests are proxied
to the backend, and nothing answered there.

**Fix:**
docker compose start backend

**Lesson:**
Same failure as Incident 10 on my laptop; containers behave the same
everywhere, which is the point of Docker. Static page loads + API fails
+ 502 → check the service behind the proxy.


## Incident 26: Server reboot (did the app recover by itself?)

**What I did:** sudo reboot, waited, SSH'd back in.

**Observed:**
- All containers came back up automatically
- Swap was still active (free -h showed ~2 GB swap)
- My tasks were still there

**Why each one survived:**
- Containers: restart: unless-stopped in compose.yaml, plus the Docker
  service itself is set to start at boot (systemd). After boot, Docker
  restarted every container that wasn't manually stopped.
- Swap: the line added to /etc/fstab makes it mount at every boot.
  Without it, swap would be gone after a reboot.
- Tasks: MongoDB data is in the named volume mongo-data, stored on the
  instance's disk (EBS), which survives reboots.

**Lesson:**
- Always test that a server recovers by itself after a reboot; reboots
  happen (patching, AWS maintenance)
- Settings made only in the running system (swapon without fstab) are
  lost on reboot; config must be persistent
- Gotcha: "unless-stopped" means a container I stopped manually with
  docker compose stop stays stopped after a reboot

**Interview angle:**
"How do you make sure your services come back after a reboot?" →
restart policies / systemd services, persistent config files, data on
persistent volumes, and actually testing a reboot.


## Incident 27: Public IP changed after stop/start

**Symptom:**
After Stop → Start, the old URL and old SSH command stopped working.
The instance had a NEW public IPv4 address.

**Investigation:**
- EC2 Details showed a different Public IPv4 address
- The Private IPv4 address stayed the same
- A simple reboot (Incident 26) had NOT changed the IP

**Cause:**
Auto-assigned public IPs are released when an instance is stopped and
a new one is given on start. A reboot keeps the same IP because the
instance never fully stops.

**Fix:**
Used the new IP for the browser and SSH.
(My SSH rule still worked, since it's based on MY IP, not the server's.)

**Lesson / real-world solution:**
- Users can't be told a new IP every time. Real setups use:
  1. An Elastic IP: a fixed public IP you attach to the instance, and/or
  2. A domain name (DNS, e.g. Route 53) pointing to it, and in bigger
     setups, a load balancer in front of several servers
- Cost note: AWS charges per hour for public IPv4 addresses, including
  an Elastic IP left unattached. Release it when not needed.

**Interview angle:**
"Your EC2 instance's IP changed after restart. Why, and how do you
prevent it?" → public IPs are released on stop; use an Elastic IP, and
point a DNS name at it (or use a load balancer).

## Incident 28: Site worked on phone but timed out on laptop

**Symptom:**
http://3.110.163.160 loaded on my phone, but on my laptop Chrome showed
"This site can't be reached... took too long to respond"
(ERR_CONNECTION_TIMED_OUT).

**Investigation:**
- Phone worked → server, containers and security group were fine
- So the problem was on the laptop side
- Chrome's address bar was actually using https://

**Cause:**
Chrome tried HTTPS (port 443) first. The server only listens on HTTP
(port 80), and the security group has no rule for 443, so those packets
were dropped → timeout.

**Fix:**
Typed http:// explicitly.

**Lesson:**
- "Works for some users, not others" → test from a second device or
  network to split client-side vs server-side problems
- Browsers increasingly default to HTTPS; a real site needs HTTPS:
  a domain name + TLS certificate (e.g. Let's Encrypt with Nginx,
  or an AWS load balancer with ACM)
- Check the exact URL/protocol before debugging the server
<<<<<<< HEAD
=======



## Incident 29: GitHub Actions couldn't assume the AWS role (OIDC)

**Symptom:**
"Get temporary AWS credentials" failed after retrying for ~2 minutes:
"Could not assume role with OIDC: Not authorized to perform
sts:AssumeRoleWithWebIdentity"

**Investigation:**
- OIDC provider existed (aws iam list-open-id-connect-providers)
- Trust policy looked correct (aws iam get-role ... AssumeRolePolicyDocument)
- Added a debug step to print the token's claims. GitHub sent:
  sub: repo:kondatrivedi@230724168/DevSecOps_Pipeline@1505241497:ref:refs/heads/main
- The trust policy expected:
  repo:kondatrivedi/DevSecOps_Pipeline:ref:refs/heads/main

**Cause:**
GitHub's token subject included the owner and repository IDs. The trust
policy used the classic name-only format, so the StringEquals condition
didn't match.

**Fix:**
Set the trust policy's sub condition to the exact value from the token.
Removed the debug step afterwards.

**Lesson:**
- Don't guess what an external system sends: print it and compare
- The IDs pin trust to the exact repo even if it's renamed or deleted and
  recreated by someone else (prevents "repo name takeover")
- Never "fix" this with a broad wildcard like repo:* — that would let any
  repo assume the role
- AI suggestions (here, Copilot) can be wrong; verify against the actual data

**Interview angle:**
"How does GitHub Actions authenticate to AWS without keys, and how do you
restrict it?" → OIDC provider + IAM role with sts:AssumeRoleWithWebIdentity,
trust policy conditions on aud and sub, pinned to the exact repo and branch.


## Incident 31: AWS CLI used old, invalid access keys

**Symptom:**
- aws login: "Profile 'default' is already configured with Access Key
  credentials"
- aws sts get-caller-identity: "InvalidClientTokenId: The security token
  included in the request is invalid"

**Cause:**
Old long-lived access keys from earlier AWS work were still saved in
~/.aws/credentials as the default profile. They were no longer valid.

**Fix:**
Moved ~/.aws/credentials aside, ran aws login to get temporary
credentials.

**Lesson:**
- The CLI picks credentials in order: environment variables → profile in
  ~/.aws/credentials and ~/.aws/config → others. Stale keys can silently
  win.
- aws sts get-caller-identity = "who am I?"; run it first when AWS
  commands fail
- Prefer temporary credentials (aws login, SSO, OIDC) over long-lived keys
  stored on disk


  ## Incident 32: terraform init found no AWS credentials

**Symptom:**
terraform init → "No valid credential sources found", ending with a
failed request to 169.254.169.254 (EC2 instance metadata).

**Investigation:**
- aws sts get-caller-identity worked, so the AWS CLI was logged in
- Terraform uses its own AWS SDK, which didn't support the aws login
  session format yet, so it fell through every credential source and
  finally tried the EC2 metadata endpoint, which only exists on EC2

**Fix:**
eval "$(aws configure export-credentials --format env)" to expose the
temporary credentials as AWS_* environment variables for Terraform.

**Lesson:**
- Different tools can resolve credentials differently, even with the same
  AWS account
- 169.254.169.254 = EC2 instance metadata service; seeing it in an error
  on a laptop means "no other credentials were found"
- Environment variables are the most widely supported way to pass
  temporary credentials between tools
>>>>>>> 10d5134 (Add Terraform setup with S3 backend)

## Incident 33: git push rejected (remote has new commits)

**Symptom:**
git push → "! [rejected] main -> main (fetch first)... the remote contains
work that you do not have locally"

**Investigation:**
git fetch, then git log --oneline main..origin/main showed a commit made
on GitHub that wasn't on my laptop [edit: what it was].

**Cause:**
A commit was made directly on GitHub. My local main was behind, and Git
refuses a push that would overwrite remote history.

**Fix:**
git pull --rebase (put my commit on top of the remote one), then git push.

**Lesson:**
- Pull before you push, especially after editing anything on GitHub's site
- Never "fix" this with git push --force on a shared branch; it deletes
  the other commits
- pull --rebase keeps history linear; a plain pull adds a merge commit


## Incident 34: CD failed after moving to a new server

**Symptom:**
Deploy step: "InvalidInstanceId ... Instances not in a valid state for
account" (exit code 254).

**Cause:**
The pipeline still targeted the old hand-made instance (stopped, so SSM
couldn't reach it). The instance ID was hardcoded in two places: the
EC2_INSTANCE_ID GitHub variable and the deploy role's IAM policy.

**Fix:**
Updated both to the Terraform-created instance (i-0d35eb58f8b77f745),
re-ran the job.

**Lesson:**
- When infrastructure is replaced, everything that references it by ID
  must be updated
- Better: tag-based targeting (send-command --targets by tag) or having
  Terraform manage the deploy role too, so IDs aren't hardcoded by hand
- A stopped instance can't receive SSM commands


## Incident 35: Drift (security group changed by hand)

**Symptom:**
After deleting the HTTP rule in the console, the site timed out.
terraform plan showed:
  ~ resource "aws_security_group" "app" { ... }   (update in-place)
  Plan: 0 to add, 1 to change, 0 to destroy.
with the missing port 80 ingress rule marked "+" inside it.

**Investigation:**
terraform plan refreshes state from AWS first, then compares real
infrastructure with the code. The rule existed in code but not in AWS.

**Cause:**
A manual change outside Terraform made reality differ from the code
("drift").

**Fix:**
terraform apply, which put the rule back. Site worked again.

**Lesson:**
- Code is the source of truth; manual console changes get detected and
  reverted on the next apply
- ~ = update in place, + = create, - = destroy, -/+ = destroy and recreate
- Teams run terraform plan on a schedule (drift detection) and restrict
  console write access in production

**Interview angle:**
"What is configuration drift and how do you handle it?" → infra no longer
matches code because of manual changes; detect with terraform plan
(scheduled or in CI), fix with apply, prevent with restricted console
access and all changes through pull requests.


## Incident 36: State lock

**Symptom:**
While one terraform apply waited at the yes/no prompt, terraform plan in
a second terminal failed with:
"Error acquiring the state lock" plus Lock Info (ID, Path, Operation:
OperationTypeApply, Who, Created).

**Cause:**
The first command held a lock on the state (use_lockfile = true creates a
.tflock file next to the state in S3). Terraform refuses to run a second
operation on the same state at the same time.

**Fix:**
Answered "no" in the first terminal; the lock was released and the
second command worked.

**Lesson:**
- Locking prevents two people (or a person and CI) from writing the state
  at once and corrupting it
- If a run crashes and leaves a stale lock: terraform force-unlock
  <LOCK_ID>, ONLY after confirming no other run is active
- Older setups used a DynamoDB table for locking; Terraform 1.10+ can lock
  with a file in S3

**Interview angle:**
"Why use remote state, and what is state locking?" → shared, durable,
versioned state for teams/CI; locking prevents concurrent writes.


## Incident 37: Full destroy and rebuild

**What I did:**
terraform destroy → reviewed "Plan: 0 to add, 0 to change, 10 to destroy"
→ yes. Then terraform apply to rebuild.

**Observed:**
- destroy removed everything (instance, IAM role/profile, security group,
  route table, IGW, subnet, VPC) in reverse dependency order
- apply recreated it all in a few minutes; after ~5 minutes of user_data
  the app was live again at a NEW IP
- New instance ID and new public IP; the task list was empty (the
  database lived on the old instance's disk)
- CD broke again, because EC2_INSTANCE_ID and the deploy role policy
  still had the old instance ID (same as Incident 34)

**Lesson:**
- The whole environment is reproducible from code in minutes, compared
  with an hour or more of clicking (and forgetting steps)
- destroy at the end of the day + apply when starting = no overnight cost
- Things referenced by hardcoded IDs break on rebuild. Fixes: target
  instances by tag in SSM (--targets Key=tag:Name,...), manage the deploy
  role in Terraform, and keep data outside the instance (managed DB, EBS
  snapshots, backups)
- Terraform destroys in reverse dependency order, the opposite of create

**Interview angle:**
"How do you make environments reproducible?" → everything in IaC, no
manual steps, user_data/config management for setup, remote state,
external storage for data.


## Incident 39: Deleted Pod came back by itself (self-healing)

**What I did:** kubectl delete pod <backend-pod>
**Observed:** A new backend Pod (new name) was created within seconds.
The app kept working, since the other replica served traffic.
**Why:** The Deployment's ReplicaSet constantly compares desired state
(replicas: 2) with actual state (1) and creates a Pod to close the gap.
**Lesson:** Pods are disposable. You declare desired state; controllers
reconcile it. Run 2+ replicas so one failure doesn't cause downtime.
**Interview angle:** "What happens if a Pod dies?" → the ReplicaSet
replaces it; with multiple replicas behind a Service there's no outage.


## Incident 40: Scaling up and down

**What I did:** kubectl scale deployment backend --replicas=4, then 2
**Observed:** 4 Pods, and the Service's EndpointSlice listed 4 IPs.
Scaling back to 2 removed 2 Pods and their endpoints.
**Lesson:** A Service automatically tracks every ready Pod matching its
selector, so scaling needs no load balancer changes. In production this
is automated by a HorizontalPodAutoscaler (HPA) based on CPU/memory.


## Incident 41: ImagePullBackOff (bad image tag)

**Symptom:** New backend Pods showed ErrImagePull, then ImagePullBackOff.
**Investigation:** kubectl describe pod → Events: "Failed to pull image
...:doesnotexist ... not found", then "Back-off pulling image".
**The app stayed up:** a rolling update only removes old Pods once new
Pods become ready. The new Pods never became ready, so the old ones kept
serving traffic.
**Fix:** kubectl rollout undo deployment/backend (back to the previous
ReplicaSet/revision).
**Lesson:**
- ImagePullBackOff = the image can't be pulled: wrong name/tag, image
  doesn't exist, private registry without credentials (imagePullSecrets),
  or no network to the registry
- Rolling updates + readiness probes protect users from a bad release
- kubectl rollout undo = a rollback in seconds


## Incident 42: CrashLoopBackOff (missing Secret)

**Symptom:** After deleting backend-secret and restarting, new Pods showed
CreateContainerConfigError (the Secret they reference doesn't exist).
[If the Secret existed but MONGO_URI was missing or wrong instead: the
container starts, crashes, and shows CrashLoopBackOff with RESTARTS
increasing.]
**Investigation:**
- kubectl describe pod → Events: 'secret "backend-secret" not found'
- For crashing containers: kubectl logs <pod> --previous shows the logs of
  the run that crashed (here: the MongoDB "undefined" URI error)
**Fix:** Recreated the Secret, kubectl rollout restart deployment/backend.
**Lesson:**
- CrashLoopBackOff = the container starts and keeps exiting; Kubernetes
  restarts it with increasing delays (same idea as Incident 9 in Docker)
- logs --previous is essential: the current container may have just
  started and show nothing useful
- Old Pods kept running during the rollout until new ones were ready


## Incident 43: Pod stuck in Pending (requests too large)

**Symptom:** New backend Pod stayed Pending.
**Investigation:** kubectl describe pod → Events: "0/1 nodes are
available: 1 Insufficient memory."
**Cause:** requests.memory: 64Gi, more than any node has. The scheduler
places Pods by their REQUESTS, so it couldn't find a node.
**Fix:** Set requests back to 64Mi and re-applied.
**Lesson:**
- Pending = not scheduled yet: not enough CPU/memory, node selector or
  taints that no node matches, or a PVC that can't be bound
- Requests decide placement; limits cap usage (exceeding the memory limit
  → OOMKilled, exit code 137)
- On EKS, a cluster autoscaler can add nodes when Pods are Pending


## Incident 44: Service had no endpoints (selector typo)

**Symptom:** Backend Pods were Running and Ready, but the API failed:
curl /api/tasks → 502 Bad Gateway (Nginx couldn't reach the backend).
**Investigation:** The backend EndpointSlice had no endpoints; the
Service selector was app: backendd, which matched no Pods.
**Cause:** Typo in the Service selector. Services find Pods only through
labels.
**Fix:** Corrected the selector to app: backend and re-applied.
**Lesson:**
- "Pods are fine but the Service doesn't work" → check endpoints first
  (kubectl get endpointslices / kubectl describe svc)
- Labels are the glue: Deployment selector, Pod template labels and
  Service selector must all match
- Same 502 as Incidents 10 and 25: the proxy is up, nothing behind it


## Incident 45: Zero-downtime rolling update

**What I did:** Pushed a new frontend image via CI, then
kubectl rollout restart deployment/frontend.
**Observed:** rollout status showed Pods replaced one by one; the site
never went down; rollout history showed a new revision.
**Why:** By default a Deployment uses RollingUpdate: it starts a new Pod,
waits until it's ready, then removes an old one. With 2 replicas and
readiness probes, there's always a ready Pod.
**Note:** Restart pulled the new image because :latest uses
imagePullPolicy: Always. In production, use unique tags (commit SHA) and
update the image in the manifest, so every version is traceable and
rollbacks are exact.
**Interview angle:** "How do you deploy without downtime?" → rolling
updates + readiness probes + multiple replicas; rollback with rollout
undo; for more control, blue/green or canary.


## Incident 46: Frontend job couldn't get AWS credentials

**Symptom:**
backend green, frontend failed at "Get temporary AWS credentials (OIDC)":
"Credentials could not be loaded... Could not load credentials from any
providers", with a hint: "Did you mean to set the id-token permission?"

**Cause:**
The permissions block (id-token: write) was added to the backend job only.
Without it, GitHub doesn't issue an OIDC token to the job. The frontend job
also had a leftover duplicate build step.

**Fix:**
Added permissions: id-token: write / contents: read to the frontend job,
removed the duplicate step.

**Lesson:**
- OIDC needs id-token: write on every job that talks to AWS
- When two jobs need the same change, diff them side by side
- Read the hint lines in logs; the action told me the answer


## Incident 47: EKS plan failed with "Invalid count argument"

**Symptom:**
terraform plan → "Invalid count argument ... in data
"aws_eks_cluster_versions" ... count = var.create &&
var.kubernetes_version == null ? 1 : 0 ... depends on resource attributes
that cannot be determined until apply"

**Cause:**
No Kubernetes version was set. The EKS module's node group then tries to
look up the cluster's default version, which depends on a cluster that
doesn't exist yet, so Terraform can't know the count at plan time.

**Fix:**
Set kubernetes_version = "1.36" explicitly.

**Lesson:**
- Terraform must know every count/for_each value at plan time; values
  that only exist after apply can't drive them
- Pin versions (Kubernetes, providers, modules) so rebuilds are identical
  and upgrades are deliberate
- aws eks describe-cluster-versions lists what's available


**Cause:**
CloudTrail (lookup by EventName=CreateAutoScalingGroup) showed:
"ServiceLinkedRoleFailure: The Service-Linked Role for this Auto Scaling
group is not yet ready for use." This was the first use of Auto Scaling in
the account. The service-linked role was being created at that moment, and
EKS's attempts to create the ASG failed before it was ready. EKS gave up,
leaving the node group stuck in CREATING.

**Fix:**
The role existed by then, so I let Terraform replace the tainted node
group (terraform plan → apply). The new node group created its ASG and
instances normally.

**Lesson:**
- First use of a service in a new AWS account can hit eventual-consistency
  races (IAM roles take time to propagate)
- Debug layer by layer: node group → ASG → instances; CloudTrail filtered
  by the exact API call gave the real reason
- The broad search missed it; searching for the specific event name found it


## Incident 52: CI push fails, ECR repository does not exist

**Symptom:** CI build-and-push step failed: "The repository with name 'devsecops-backend'
does not exist in the registry with id '906372887526'". Tests in the same job passed.

**Investigation:** The error was in the push to ECR, not the build or tests. Checked
`terraform plan` in infra/ecr; the repos it manages were gone.

**Cause:** The ECR repos were destroyed during the EKS cleanup, even though they were meant
to stay. ECR lives in its own Terraform folder and state specifically so it survives EKS
destroys.

**Fix:** `terraform apply` in infra/ecr recreated both repos and lifecycle policies, then
re-ran the CI jobs.

**Lesson:** Separate states protect you only if you destroy in the right folder. Before
`terraform destroy`, check `pwd` and read the plan's resource list. Anything persistent
(registries, state buckets) should never appear in a destroy you meant for temporary infra.
Because everything is code, recovery took one command.

**Interview angle:** "Why split Terraform into multiple states?" → Different lifecycles:
long-lived resources (ECR, state bucket) vs throwaway environments (EKS). It limits the
blast radius of a destroy and makes plans faster and safer.


## Incident 52: CI push fails, ECR repository does not exist

**Symptom:** CI build-and-push step failed: "The repository with name 'devsecops-backend'
does not exist in the registry with id '906372887526'". Tests in the same job passed.

**Investigation:** The error was in the push to ECR, not the build or tests. Checked
`terraform plan` in infra/ecr; the repos it manages were gone.

**Cause:** The ECR repos were destroyed during the EKS cleanup, even though they were meant
to stay. ECR lives in its own Terraform folder and state specifically so it survives EKS
destroys.

**Fix:** `terraform apply` in infra/ecr recreated both repos and lifecycle policies, then
re-ran the CI jobs.

**Lesson:** Separate states protect you only if you destroy in the right folder. Before
`terraform destroy`, check `pwd` and read the plan's resource list. Anything persistent
(registries, state buckets) should never appear in a destroy you meant for temporary infra.
Because everything is code, recovery took one command.

**Interview angle:** "Why split Terraform into multiple states?" → Different lifecycles:
long-lived resources (ECR, state bucket) vs throwaway environments (EKS). It limits the
blast radius of a destroy and makes plans faster and safer.


**Cause (updated):** Not only the ECR repos but also the S3 state bucket
(devsecops-tfstate-906372887526) were gone, most likely deleted by hand in the console during
the EKS cleanup. Terraform's EKS destroy never touches either.

**Fix (updated):** Recreated the state bucket with the CLI (versioning on, public access
blocked), then `terraform init` + `terraform apply` in infra/ecr recreated both repos.
The states for infra/ and infra/eks were lost with the bucket. That's safe only because
nothing they created still exists in AWS.

**Lesson (added):** Never delete the state bucket. Without state, Terraform forgets
everything it created, and any resource still running becomes an untracked orphan.
Bucket versioning lets you restore deleted or corrupted state.