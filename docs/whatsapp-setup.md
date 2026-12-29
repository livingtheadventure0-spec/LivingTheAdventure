# WhatsApp booking confirmations: setup (one time)

The website is ready. It sends nothing on WhatsApp until you finish these steps
and turn the switch on in **Admin → Settings → WhatsApp confirmations**.

There are two ways. **Use A (AiSensy)**: it needs no Meta developer account.
B (Meta directly) is kept below for later.

---

## A. Through AiSensy (recommended)

AiSensy is an official Meta partner. You pay AiSensy's monthly plan (the plan must
include **API campaigns**) plus Meta's small charge per message.

1. **Sign up:** open **app.aisensy.com** and sign up with your business email.
2. **Connect your number:** tap **Connect WhatsApp / Apply for WhatsApp Business API**.
   Sign in to Facebook in the pop-up, pick or create the **Living The Adventure** business,
   and add your business number. If AiSensy offers to keep the number in the WhatsApp
   Business app (coexistence), choose it.
3. **Template:** go to **Manage → Template Messages → New**.
   Category **Utility**, name **booking_confirmed**, language **English**, and the body
   text from section B2 below (keep `{{1}}`…`{{6}}`). Submit and wait for **Approved**.
4. **API campaign:** go to **Campaigns → + Launch → API Campaign**. Name it
   **booking_confirmed**, choose the approved template, and set it **Live**.
5. **API key:** go to **Manage → Developer / API Key → Generate**, then copy it.
   Treat it like a password: don't send it in chat.
6. **AWS:** save the key as the setting `AISENSY_API_KEY`, as shown in section C below.
   If your campaign isn't named booking_confirmed, also save `AISENSY_CAMPAIGN` = its exact name.
7. **Turn on:** in **Admin → Settings → WhatsApp confirmations** it should say
   "Connected through AiSensy". Send a test to your own number, then switch it **On**.

---

## B. Directly with Meta

**Cost:** Meta charges about ₹0.12–0.15 per confirmation (the "utility" price for
India). There's no monthly fee. You pay Meta directly with a card in WhatsApp Manager.

**You need:** a phone number for the business that is **not** already used on
the WhatsApp or WhatsApp Business app. You can use a new SIM. You can also move
your current number, but then it stops working in the app.

## B1. Create the WhatsApp account (about 20 minutes)
1. Open **developers.facebook.com** → **My Apps** → **Create app** → choose **Business** → name it "Living The Adventure".
2. In the app, add the product **WhatsApp** and click **Set up**.
3. Under **WhatsApp → API Setup**, click **Add phone number**. Enter the business number and type the code Meta sends you.
4. In **business.facebook.com → Settings → Business info**, start **Business verification**. Meta may ask for a GST or shop document. You can test before verification finishes.

## B2. Create the message template (Meta approves it in a few minutes to 1 day)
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

## B3. Get the two keys (the website needs them)
1. **Phone number ID:** in **developers.facebook.com → your app → WhatsApp → API Setup**, copy the **Phone number ID** (a long number).
2. **Permanent token:**
   1. Go to **business.facebook.com → Settings → Users → System users → Add**. Name it "website" and give it the **Admin** role.
   2. Click **Assign assets**, choose your app, and turn on full control.
   3. Click **Generate new token**, choose your app, and tick `whatsapp_business_messaging` and `whatsapp_business_management`.
   4. Set **Token expiration** to **Never** and copy the token. Keep it secret: don't send it in chat or email.

## B4. Add them to the website's server
Save these settings as shown in section C below:
1. `WHATSAPP_TOKEN` = the token from step B3.2.
2. `WHATSAPP_PHONE_NUMBER_ID` = the number from step B3.1.
3. If you set up AiSensy before, also `WHATSAPP_PROVIDER` = `meta`. Without it, the website
   keeps using AiSensy for as long as `AISENSY_API_KEY` is there.

## B5. Turn it on
1. Open **Admin → Settings → WhatsApp confirmations**. It should say **Connected**.
2. Type your own mobile number and click **Send test**. Check WhatsApp on your phone.
3. If the test arrived, turn the **switch On**. Every new paid booking now also gets the
   confirmation on WhatsApp, and so do cash/UPI bookings you add with "Send confirmation" ticked.
   Email confirmations keep working as before.

**"Not sure"** means no clear answer came back, so the message may have gone. Check with the
customer, or in AiSensy, before you send it again.

**If a message doesn't arrive,** look at the card's **Recent** list. "Not sent" comes
with the reason, for example a template that isn't approved yet (step B2, or A3 with AiSensy).
With AiSensy, "Accepted" only means AiSensy took the message. If the customer's number isn't
on WhatsApp, you may see that only in AiSensy, on the campaign's own page.

---

## C. How to save a setting on AWS
1. Sign in to the AWS account of Living The Adventure and choose the region **Mumbai (ap-south-1)**.
2. Open **Systems Manager → Parameter Store → Create parameter**.
3. **Name:** `/lta/api/` followed by the setting's name, for example `/lta/api/AISENSY_API_KEY`.
4. **Type:** **SecureString**. Paste the value and click **Create parameter**.
5. The server reads its settings when it starts. To start it again: on GitHub open
   **Actions → the release workflow → Run workflow** (branch `responsiveui`) and wait until it is green.
