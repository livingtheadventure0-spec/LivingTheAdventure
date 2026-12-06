# WhatsApp booking confirmations: setup (one time)

The website is ready. It sends nothing on WhatsApp until you finish these steps
and turn the switch on in **Admin → Settings → WhatsApp confirmations**.

**Cost:** Meta charges about ₹0.12–0.15 per confirmation (the "utility" price for
India). There's no monthly fee. You pay Meta directly with a card in WhatsApp Manager.

**You need:** a phone number for the business that is **not** already used on
the WhatsApp or WhatsApp Business app. You can use a new SIM. You can also move
your current number, but then it stops working in the app.

---

## 1. Create the WhatsApp account (about 20 minutes)
1. Open **developers.facebook.com** → **My Apps** → **Create app** → choose **Business** → name it "Living The Adventure".
2. In the app, add the product **WhatsApp** and click **Set up**.
3. Under **WhatsApp → API Setup**, click **Add phone number**. Enter the business number and type the code Meta sends you.
4. In **business.facebook.com → Settings → Business info**, start **Business verification**. Meta may ask for a GST or shop document. You can test before verification finishes.

## 2. Create the message template (Meta approves it in a few minutes to 1 day)
1. Open **business.facebook.com → WhatsApp Manager → Message templates → Create template**.
2. Category: **Utility**. Name: **booking_confirmed**. Language: **English**.
3. Paste this as the **Body**. Keep the `{{1}}`…`{{6}}` exactly as they are:

```
Hi {{1}}, your booking is confirmed! 🎉

Trip: {{2}}
Date: {{3}}
Travellers: {{4}}
Paid: {{5}}
Booking ID: {{6}}

Your ticket and trip details are in your Profile at livingtheadventure.in/profile. Reply here if you have any questions.
```

4. Meta asks for sample values. Use: `Priya`, `Kalsubai Night Trek`, `Sat, 20 Dec 2026`, `2 people`, `₹3,000`, `AB12CD34`.
5. Submit, and wait for the status **Active**.

## 3. Get the two keys (the website needs them)
1. **Phone number ID:** in **developers.facebook.com → your app → WhatsApp → API Setup**, copy the **Phone number ID** (a long number).
2. **Permanent token:**
   1. Go to **business.facebook.com → Settings → Users → System users → Add**. Name it "website" and give it the **Admin** role.
   2. Click **Assign assets**, choose your app, and turn on full control.
   3. Click **Generate new token**, choose your app, and tick `whatsapp_business_messaging` and `whatsapp_business_management`.
   4. Set **Token expiration** to **Never** and copy the token. Keep it secret: don't send it in chat or email.

## 4. Add them to the website's server
1. Open **vercel.com → the backend project → Settings → Environment Variables**.
2. Add `WHATSAPP_TOKEN` = the token from step 3.2.
3. Add `WHATSAPP_PHONE_NUMBER_ID` = the number from step 3.1.
4. Go to **Deployments**, then on the newest one click **⋯ → Redeploy**.

## 5. Turn it on
1. Open **Admin → Settings → WhatsApp confirmations**. It should say **Connected**.
2. Type your own mobile number and click **Send test**. Check WhatsApp on your phone.
3. If the test arrived, turn the **switch On**. Every new paid booking now also gets the
   confirmation on WhatsApp, and so do cash/UPI bookings you add with "Send confirmation" ticked.
   Email confirmations keep working as before.

**If a message doesn't arrive,** the card's **Recent** list shows the reason. For
example, "This number isn't on WhatsApp", or "Template not approved yet" if step 2
is still pending.
