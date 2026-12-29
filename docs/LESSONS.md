# Lessons learned

Real problems I hit while building this project, and how I solved them. Each one ended with a change so it can't happen the same way again.

---

### 1. GitHub Actions couldn't assume the AWS role (OIDC)

**Problem:** `Not authorized to perform sts:AssumeRoleWithWebIdentity`, even though the OIDC provider and trust policy looked correct.
**How I found it:** Instead of guessing, I printed the token's claims in a debug step. GitHub's `sub` claim included the owner and repository **IDs**, but my trust policy expected the name-only format.
**Fix:** Matched the trust policy to the exact subject and removed the debug step.
**Lesson:** Don't guess what another system sends: inspect it. And never "fix" a trust policy with a wildcard like `repo:*`.

### 2. EKS node group stuck in CREATING

**Problem:** No Auto Scaling group, no instances, and Terraform waiting forever.
**How I found it:** Layer by layer: node group → Auto Scaling group → instances. CloudTrail showed a first-use service-linked-role race, and the console's **Health issues** tab showed the real blocker: the instance type wasn't allowed on the account's **Free plan**.
**Fix:** Switched to an eligible instance type (`c7i-flex.large`).
**Lesson:** Check account-level limits as well as your own code.

### 3. A fix that added a critical vulnerability

**Problem:** To make tests pass, I downgraded Mongoose. The next pipeline run **failed at Trivy**: the older MongoDB driver had a critical CVE. A second critical finding came from npm bundled in the Node base image.
**Fix:** Went back to the patched driver and changed the **test runner** instead (Node's built-in `node --test`), and removed npm from the runtime image.
**Lesson:** Change the tool, not the security posture. Because the scan runs **before push**, the vulnerable image never left CI.

### 4. Credentials expired in the middle of `terraform apply`

**Problem:** A 20-minute EKS apply failed halfway with an expired token; the state was saved to `errored.tfstate` and stayed locked.
**Fix:** Recovered with `terraform force-unlock` and `terraform state push`, then switched to a `credential_process` AWS profile so credentials refresh automatically.
**Lesson:** Long-running jobs need credentials that refresh, and partial state must never be thrown away.

### 5. The Terraform state bucket was deleted

**Problem:** CI said the ECR repository didn't exist, and then Terraform couldn't find its **state bucket**: both had been deleted by hand during a cleanup.
**Fix:** Recreated the bucket (with **versioning** and public access blocked) and re-applied ECR from code in one command.
**Lesson:** Without state, Terraform forgets what it created. Long-lived resources live in their own state, and the bucket is versioned so state can be restored.

### 6. One space broke the deploy

**Problem:** The deploy script failed with `--document-name: command not found`.
**Cause:** A space after a `\` at the end of a line, so the next line ran as a separate command. Windows line endings (CRLF) made it worse.
**Fix:** LF line endings via `.gitattributes`, trimmed whitespace, and added **shellcheck** to CI, which now catches this automatically.

### 7. `terraform destroy` failed: VPC has dependencies

**Problem:** Destroy failed with `DependencyViolation`.
**Cause:** Kubernetes created a Load Balancer and security group for my Service; Terraform didn't know about them.
**Fix:** Delete Kubernetes resources first, check for leftovers, then destroy.
**Lesson:** Not everything in your cloud account is in your Terraform state.

### 8. GitOps: deploy and roll back with Git only

**What I did:** Changed replicas in the Helm values and pushed; ArgoCD synced the cluster. Then `git revert`; ArgoCD rolled back. Manual `kubectl` changes were undone automatically.
**Lesson:** Git is the source of truth, every change has an audit trail, and a rollback is a revert.

### 9. Monitoring that tells you before users do

**What I did:** Scaled the backend to 0. The `TaskflowBackendDown` alert went Pending → Firing after 1 minute, and resolved after scaling back.
**Lesson:** Alert on symptoms that matter, use a `for:` duration to avoid noise, and check alerts **resolve** as well as fire.

### 10. Security headers found by DAST

**What I did:** An OWASP ZAP baseline scan of the running app found 8 warnings (no CSP, no anti-clickjacking header, server version exposed). After adding headers in Nginx: 4, all reviewed and accepted with reasons.
**Lesson:** SAST, SCA and DAST each find different things. Not every warning needs a fix, but every one needs a decision.