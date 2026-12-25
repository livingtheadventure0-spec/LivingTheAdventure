# Living The Adventure on AWS

Everything is in **one AWS account** (the main one, ending 5747), in Mumbai, in one CloudFormation stack called `lta`.

| Part | Where |
|---|---|
| Website, `www.livingtheadventure.in` | S3 + CloudFront |
| Admin, `admin.livingtheadventure.in` | S3 + CloudFront |
| API, `/api/...` on both addresses | Lambda `lta-api` (starts in `Backend/aws/handler.py`) |
| Photos and videos | S3 `lta-media-<account>` + CloudFront |
| Database | RDS `lta-db` (made by hand, not part of the stack) |
| Settings and keys | Parameter Store, under `/lta/api/` |
| Timed jobs | EventBridge Scheduler, names starting `lta-` |

## Publish a change
Merge a pull request into `responsiveui`. GitHub then checks that everything builds and puts it live, in about
5-10 minutes (`.github/workflows/release.yml`). Watch it under **Actions > Release** on GitHub.

- Red cross on the pull request: something doesn't build. Don't merge it yet.
- Red cross after merging: GitHub emails whoever merged. Open the run to see which step stopped.
- Publish the same code again: Actions > Release > Run workflow.
- Changes to `docs/` and `.md` files alone don't publish.

GitHub holds no AWS key. AWS trusts this repository's `responsiveui` branch only, through the role
`lta-github-deploy` in the small stack `lta-github` (`github.yaml`). That role can't change permissions, buckets or
the database, so a change to those parts of `stack.yaml` stops with "not authorized" and is published by hand:

    AWS_PROFILE=lta-main infra/deploy.sh          # everything
    AWS_PROFILE=lta-main infra/deploy.sh sites    # only website and admin pages

`github.yaml` itself is always applied by hand:

    aws cloudformation deploy --stack-name lta-github --template-file infra/github.yaml --capabilities CAPABILITY_NAMED_IAM

## Change a setting or key
Edit it in the AWS console: Systems Manager > Parameter Store > `/lta/api/NAME`. The API reads settings only
when it starts, so then run this to restart it:

    aws lambda update-function-configuration --function-name lta-api --description "restarted $(date)" --profile lta-main --region ap-south-1

## Something is wrong
- API errors: CloudWatch > Log groups > `/aws/lambda/lta-api` (kept 14 days).
- Undo a bad change: on GitHub open the merged pull request, press **Revert**, and merge that.

## Files
- `stack.yaml` - everything AWS has to create
- `github.yaml` - lets GitHub publish merged code
- `web-router.js` - page addresses, old-link redirects, pages for Google and WhatsApp previews
- `web-response.js`, `admin-router.js` - small helpers for CloudFront
- `test-router.mjs` - `node infra/test-router.mjs` compares the redirects with the old Vercel rules
- `set-razorpay.py` - changes the Razorpay key safely
- `settings.py` - saves a settings file to Parameter Store (shows names, never values)
