#!/bin/bash
# Puts the website, admin and API on AWS. Safe to run again: it only changes what is different.
#   AWS_PROFILE=lta-main infra/deploy.sh          everything
#   AWS_PROFILE=lta-main infra/deploy.sh sites    only the website and admin pages
# Switches, remembered from the last run when left out:
#   CERTIFICATE_ARN=...  TIMED_JOBS=ENABLED|DISABLED  MAX_COPIES=20
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION=ap-south-1 AWS_PAGER=""
STACK=lta
BUILD=$(mktemp -d); trap 'rm -rf "$BUILD"' EXIT

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
[[ $ACCOUNT == *5747 ]] || { echo "Stopped: this is account $ACCOUNT, not the main account ending 5747."; exit 1; }
output() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

if [[ ${1:-all} != sites ]]; then
  echo "1. Building the API"
  python3.12 -m pip install -q --disable-pip-version-check --no-compile --target "$BUILD/api" \
    --platform manylinux2014_aarch64 --platform manylinux_2_28_aarch64 --python-version 3.12 \
    --implementation cp --only-binary=:all: -r Backend/requirements-aws.txt
  # Installed along with Firebase but never used by sign-in or notifications.
  rm -rf "$BUILD"/api/{grpc,grpc_status,google/cloud,bin,passlib/tests}
  # Only files known to git, so .env and other private files can't slip in.
  git ls-files --cached --others --exclude-standard Backend | grep -E '\.(py|png|svg|ttf|otf|json)$' | grep -vE '^Backend/(scripts|migrations|api)/|^Backend/vercel.json' \
    | sed 's#^Backend/##' | tar -C Backend -cf - -T - | tar -C "$BUILD/api" -xf -
  # Ready-to-run copies of the code, so each start doesn't have to prepare them again.
  python3.12 -m compileall -q -j 0 --invalidation-mode unchecked-hash "$BUILD/api" || true
  find "$BUILD/api" -exec touch -t 202601010000 {} +
  (cd "$BUILD/api" && find . -type f | LC_ALL=C sort | zip -qX "$BUILD/api.zip" -@)
  SIZE=$(du -sm "$BUILD/api" | cut -f1); echo "   $SIZE MB of 250 MB allowed"

  echo "2. Uploading it"
  CODE_BUCKET=lta-deploy-$ACCOUNT
  aws s3api head-bucket --bucket "$CODE_BUCKET" 2>/dev/null || aws s3 mb "s3://$CODE_BUCKET" >/dev/null
  CODE_KEY=api/$(shasum -a 256 "$BUILD/api.zip" | cut -c1-16).zip
  aws s3 cp --quiet "$BUILD/api.zip" "s3://$CODE_BUCKET/$CODE_KEY"

  echo "3. Updating AWS (the first time takes about 5-10 minutes)"
  SECRET=$(aws ssm get-parameter --name /lta/deploy/ORIGIN_SECRET --with-decryption --query Parameter.Value --output text 2>/dev/null) || {
    SECRET=$(openssl rand -hex 32)
    aws ssm put-parameter --name /lta/deploy/ORIGIN_SECRET --type SecureString --value "$SECRET" >/dev/null
  }
  python3 infra/render.py > "$BUILD/stack.yaml"
  PARAMS=(CodeBucket="$CODE_BUCKET" CodeKey="$CODE_KEY" OriginSecret="$SECRET")
  [[ -n ${CERTIFICATE_ARN:-} ]] && PARAMS+=(CertificateArn="$CERTIFICATE_ARN")
  [[ -n ${TIMED_JOBS:-} ]] && PARAMS+=(TimedJobs="$TIMED_JOBS")
  [[ -n ${MAX_COPIES:-} ]] && PARAMS+=(MaxCopies="$MAX_COPIES")
  aws cloudformation deploy --stack-name $STACK --template-file "$BUILD/stack.yaml" --s3-bucket "$CODE_BUCKET" \
    --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --parameter-overrides "${PARAMS[@]}"

  echo "4. Database set-up (new tables and columns, if any)"
  aws lambda invoke --function-name lta-api --cli-binary-format raw-in-base64-out --payload '{"job":"upgrade"}' \
    --query FunctionError --output text "$BUILD/upgrade.json" | grep -qx None || { cat "$BUILD/upgrade.json"; exit 1; }
  cat "$BUILD/upgrade.json"; echo
fi

echo "5. Building the website and admin"
[[ -d Frontend/myapp/node_modules ]] || (cd Frontend/myapp && npm ci)
[[ -d AdminFrontend/my-project/node_modules ]] || (cd AdminFrontend/my-project && npm ci)
MEDIA_ORIGIN="https://$(output MediaAddress)"; export MEDIA_ORIGIN
(cd Frontend/myapp && npx vite build --outDir "$BUILD/web" --logLevel error) & WEB=$!
(cd AdminFrontend/my-project && npx vite build --outDir "$BUILD/admin" --logLevel error) & ADMIN=$!
wait $WEB; wait $ADMIN
find "$BUILD/web" "$BUILD/admin" -name '*.map' -delete
cp "$BUILD/web/index.html" "$BUILD/web/private.html"; cp "$BUILD/web/index.html" "$BUILD/web/404.html"

echo "6. Uploading them"
for site in web admin; do
  [[ $site == web ]] && { BUCKET=$(output WebBucket); CDN=$(output WebCdnId); } || { BUCKET=$(output AdminBucket); CDN=$(output AdminCdnId); }
  # Older assets are kept, so a page someone already has open keeps working.
  aws s3 cp --quiet --recursive "$BUILD/$site/assets" "s3://$BUCKET/assets" --cache-control "public, max-age=31536000, immutable"
  aws s3 cp --quiet --recursive "$BUILD/$site" "s3://$BUCKET" --exclude "assets/*" --exclude "*.html" --cache-control "public, max-age=3600"
  aws s3 cp --quiet --recursive "$BUILD/$site" "s3://$BUCKET" --exclude "*" --include "*.html" --cache-control "public, max-age=0, must-revalidate"
  aws cloudfront create-invalidation --distribution-id "$CDN" --paths "/*" >/dev/null
done

echo "Done."
echo "  Website: https://$(output WebAddress)"
echo "  Admin:   https://$(output AdminAddress)"
