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
Sign in (`aws login --profile lta-main`), then from the project folder:

    AWS_PROFILE=lta-main infra/deploy.sh          # everything
    AWS_PROFILE=lta-main infra/deploy.sh sites    # only website and admin pages

Pushing to GitHub does **not** publish by itself, as it did on Vercel.

## Change a setting or key
Edit it in the AWS console: Systems Manager > Parameter Store > `/lta/api/NAME`. The API reads settings only
when it starts, so then run this to restart it:

    aws lambda update-function-configuration --function-name lta-api --description "restarted $(date)" --profile lta-main --region ap-south-1

## Something is wrong
- API errors: CloudWatch > Log groups > `/aws/lambda/lta-api` (kept 14 days).
- Undo a bad change: go back to the earlier code in git and run `infra/deploy.sh` again.

## Files
- `stack.yaml` - everything AWS has to create
- `web-router.js` - page addresses, old-link redirects, pages for Google and WhatsApp previews
- `web-response.js`, `admin-router.js` - small helpers for CloudFront
- `test-router.mjs` - `node infra/test-router.mjs` compares the redirects with the old Vercel rules
- `set-razorpay.py` - changes the Razorpay key safely
- `settings.py` - saves a settings file to Parameter Store (shows names, never values)
