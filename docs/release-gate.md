# Production release gate

Use this proposed checklist before deploying to production or assigning a production domain. The maintainer records the evidence and approves the action. CI supplies the test result.

## What can trigger a release

| Path | Evidence and control |
| --- | --- |
| GitHub Actions | [CI](../.github/workflows/ci.yml) runs **Game checks** on pull requests and on pushes to `main` or `ci/rehearsal-*`. It tests and builds the game and runs offline Chromium. GitHub can require that job from GitHub Actions for merges to `main`. For this release gate, require explicit success because GitHub branch protection may accept skipped or neutral required checks. [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) |
| Vercel Git integration | A connected repository can deploy its configured production branch. [Vercel configuration](../vercel.json) describes the build, region and runtime. Which Git triggers are enabled is a project setting. If Git deployment is enabled, verify how domain assignment is controlled before relying on the manual gate. Required Vercel Deployment Checks can hold domain assignment even after a deployment exists. [Vercel Git](https://vercel.com/docs/git) · [Deployment Checks](https://vercel.com/docs/deployment-checks) |
| Manual builds | The documented Vercel MCP and CLI production paths upload or build source. A dashboard source or Git ref action, where available, needs the same source check. Check the deployed source and output against the approved export or commit before approving the production domain. [Vercel operations](vercel.md#release-from-a-checkout) |
| Promotion and rollback | A maintainer can move production domains in Vercel. Promoting a preview rebuilds with production settings. A staged production build can be given the domain directly. Verify the deployment that will receive the domain even if it is already Ready. A domain change can leave older workers running. Check compatibility with the rooms they still serve. [Promotion](https://vercel.com/docs/deployments/promoting-a-deployment) · [Rollback](https://vercel.com/docs/deployments/rollback-production-deployment) · [Room checkpoint checklist](room-checkpoints.md#release-checklist) |

The 20 December 2026 read-only review found the production alias Ready at the previously verified [2.0.0 release](../CHANGELOG.md#200--2026-12-20). That release's source is `a361d9f59c78899e590137926e95250390e6fd23`, established by the source archive and served-file comparison. The available Vercel metadata did not supply a Git SHA. GitHub `main` was already at `2abfe67c508abcc3557b26eab7dd0b3b105f6f53`. Repository ID and URL searches found no matching Vercel Git connection, and the deployment history showed one newer manual protected preview and no newer production deployment. Hooks and other project settings remain unverified.

GitHub reported `main` as unprotected and returned no applicable rules or visible rulesets. The classic protection detail endpoint returned HTTP 403, so a maintainer should confirm those settings directly before changing them. Obtain separate maintainer approval for live deployment, promotion or rollback, and for any change to branch protection, rulesets, Git integration, deployment checks or Vercel settings.

## Approve the exact production revision

1. Record the full Git commit SHA, intended production deployment or source export, and rollback target. Build or upload from a clean export of that commit. For an existing deployment, use provider source metadata or the release record tying its build and served files to that exact source. An identical Git tree, matching version number or a green check on a different commit is insufficient.
2. In `Ken-Mok/goldfish-recess`, find the newest run of the approved `.github/workflows/ci.yml` workflow for that exact SHA, from a `push` to `main`. Verify the run's source and destination repository, event, branch, full head SHA and workflow ID. Independently review the workflow at that SHA against the maintainer-approved checks, including what it checks out and runs. A workflow with the right name can still have different steps. For a rehearsal only, use the precisely named test branch instead of `main`.
3. Use the latest attempt of that run. Require the workflow and its single **Game checks** job to be `completed` with conclusion `success`. Match the job SHA and attempt to the run. Inspect checkout, Node and Python setup, `npm ci`, Node tests, the seeded comparison, the build, pinned browser dependencies, Chromium installation, and offline Chromium smoke. Require each step to have completed successfully. Valid balance changes are advisory and get their own review. Failure, cancellation, neutral or skipped checks, an unfinished or partial attempt, missing or unavailable evidence, and ambiguous run selection all hold the release. Earlier successes cannot replace a newer attempt.
4. Immediately before the live action, check the newest run and attempt again and confirm the deployment or export still maps to the approved SHA. Record the run link, attempt, job and required-step results, source/build evidence, deployment target, rollback choice and the maintainer's approval. A changed candidate, superseded result or rebuilt deployment needs fresh verification.

Use the authenticated GitHub CLI and `jq` to read the candidates. Run this from the exact source checkout. The commands only read GitHub metadata.

```bash
set -euo pipefail
repo=Ken-Mok/goldfish-recess
sha=$(git rev-parse --verify 'HEAD^{commit}')
branch=main
workflow_id=$(gh api "repos/$repo/actions/workflows/ci.yml" --jq \
  'select(.path == ".github/workflows/ci.yml" and .state == "active") | .id')
test -n "$workflow_id"
gh api --method GET --paginate "repos/$repo/actions/workflows/$workflow_id/runs" \
  -f head_sha="$sha" -f event=push -f branch="$branch" -f per_page=100 |
  jq -s '[.[].workflow_runs[] |
    {id, workflow_id, path, event, head_branch, head_sha, run_attempt, status, conclusion,
     repository: .repository.full_name, source: .head_repository.full_name, created_at}] |
    sort_by(.created_at) | reverse'
```

Set `run_id` and `attempt` from the newest matching row. Confirm the latest attempt in the run metadata before reading its jobs. If the list is empty or the newest run is ambiguous, hold the release.

```bash
set -euo pipefail
repo=Ken-Mok/goldfish-recess
: "${run_id:?Set the selected run ID}" "${attempt:?Set its latest attempt}"
gh api "repos/$repo/actions/runs/$run_id" --jq \
  '{id, workflow_id, path, event, head_branch, head_sha, run_attempt, status, conclusion,
    repository: .repository.full_name, source: .head_repository.full_name}'
gh api --paginate "repos/$repo/actions/runs/$run_id/attempts/$attempt/jobs" |
  jq -s '[.[].jobs[] |
    {run_id, name, head_sha, run_attempt, status, conclusion,
     steps: [.steps[] | {name, status, conclusion}]}]'
```

## Recovery and rollback

- For a failed game or build check, fix the cause and obtain fresh evidence for the corrected commit. For a transient CI problem, a maintainer may rerun the workflow. Evaluate the latest complete attempt for the same SHA. If the workflow definition is broken, review and fix it, then run the approved checks on the new exact commit.
- If an urgent release cannot wait for workflow recovery, a maintainer must separately approve an infrastructure exception. Use a clean export at the recorded SHA and an independently reviewed equivalent run of the pinned installs, Node tests, balance check, build and offline Chromium smoke. Record logs, artifact provenance and the explicit exception as manual evidence. A failing product check still holds the release.
- For rollback, prefer the earlier verified deployment with its original source and build evidence and explicit maintainer approval. Historical release verification can support restoring that existing deployment. A new build of an older revision needs fresh gate evidence or an approved infrastructure exception. Verify cache compatibility before moving the alias, and record which deployment and namespace will serve reconnecting players. [Checkpoint rollback checklist](room-checkpoints.md#release-checklist)

## Non-production rehearsal

The existing rehearsal branch `ci/rehearsal-2-20261220` supplies historical GitHub Actions evidence. These decisions apply to the rehearsal only.

| Candidate SHA | Result |
| --- | --- |
| `a0e6fc16b9941d4959d7e627effced5f9b9dd3f8` | Hold. The deliberately failing comparison stopped **Game checks** before the required steps finished. [Failed run](https://github.com/Ken-Mok/goldfish-recess/actions/runs/50624993880) |
| `f835b291b68ef314c9b7e6fb80698fd8a583378b` | Rehearsal pass. This exact SHA ran the reviewed workflow and completed all required steps. [Passing run](https://github.com/Ken-Mok/goldfish-recess/actions/runs/50625094893) |
| `73412c8e6101b8e7cc1b617c87d817fec7a543cb` | Hold. It has the same tree as the passing rehearsal SHA, but an exact-SHA search returned no workflow run for it. |
