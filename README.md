# Context Cards

**Learn the words you meet. Practise the mistakes you make.**

![Context Cards in Obsidian: reading The Call of Cthulhu alongside an editable vocabulary draft](docs/images/context-cards-obsidian.png)

## 1. Install Obsidian

Install [Obsidian Desktop](https://obsidian.md/download) **1.11.5 or later** for ChatGPT sign-in. Create or open a vault.

## 2. Set up Anki

1. Install and open [Anki Desktop](https://apps.ankiweb.net/) on the same computer.
2. Go to **Tools → Add-ons → Get Add-ons**. Enter `2055492159` to install [AnkiConnect](https://ankiweb.net/shared/info/2055492159).
3. Confirm and restart Anki. **Keep Anki open when exporting cards.**

Context Cards creates the deck and note type on your first export.

## 3. Install BRAT

In Obsidian, go to **Settings → Community plugins** and enable them if prompted. Click **Browse**, find **BRAT**, then select **Install → Enable**.

## 4. Install Context Cards through BRAT

1. Open **Settings → BRAT → Add beta plugin** and paste the repository name:

   ```text
   dmitriikuleshov/context-cards-obsidian
   ```

2. Install the latest release. Enable **Context Cards** under **Settings → Community plugins** if needed.
3. Open **Settings → Context Cards → Anki**. Keep the server at `http://127.0.0.1:8765` and leave the API key blank unless you set one in AnkiConnect.
4. Click **Check connection** under **Check Anki** to see your deck count.

## 5. Sign in with ChatGPT

1. Open **Settings → Context Cards → AI connection**. Change **Provider** from **Ollama** to **ChatGPT · subscription**.
2. Click **Continue with ChatGPT**. Sign in and approve plan access in your browser.
3. Back in Obsidian, click **Enable plan usage** if prompted. Once **Connected**, choose a **ChatGPT model**.

You need internet access and an eligible ChatGPT plan. OpenAI receives your selection and its context. Your plan’s usage limits apply. No API key is required.

## 6. Create cards

In **Reading Mode** or **Live Preview**, select text in a Markdown note. Use the buttons beside your selection or the command palette.

### Explain word / phrase

Select **put off** in “We put off the trip until Friday.” This command explains the phrase in context (“postpone”) and gives examples.

Edit the draft, then click **Preview cards → Add to Anki**. One note creates two cards:

- **Recognition** — What does *put off* mean?
- **Recall** — Complete the original sentence: “We ___ the trip until Friday.”

### Find mistakes

Select a passage you wrote and run **Find mistakes**. Click a highlight to see the correction and why it matters. For example, “She **go** to work” becomes “She **goes** to work.”

1. Check **Create an Anki card** for each grammar or vocabulary correction you want to practise.
2. Click **Review N cards** and use **Flip card** to check each answer.
3. Click **Add N cards to Anki** to export one card per correction.

By default, cards go to `English::Writing mistakes` and the Markdown review goes to `English/Writing reviews` in your vault.

[Setup guide and troubleshooting](https://github.com/dmitriikuleshov/context-cards-obsidian/blob/main/docs/SETUP.md) · [CMUdict pronunciation data license](https://github.com/dmitriikuleshov/context-cards-obsidian/blob/main/data/CMUDICT-LICENSE.txt)

