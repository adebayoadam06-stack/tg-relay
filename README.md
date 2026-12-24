# Telegram report relay

## Start here

1. **[Download the setup guide (PDF)](https://github.com/adebayoadam06-stack/tg-relay/releases/download/v1.0.0/Telegram-Relay-Setup.pdf)** for the full walkthrough, from creating a Telegram bot to testing delivery.
2. **[Download the Windows x64 key generator (ZIP)](https://github.com/adebayoadam06-stack/tg-relay/releases/download/v1.0.0/RelaySetup-Windows.zip)** to create the upload key for one PC. Extract the ZIP and open `RelayKeyGen.exe` once.
3. When you have your bot token, chat ID and generated keys, use the button below to deploy your own relay.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/adebayoadam06-stack/tg-relay)

The [release page](https://github.com/adebayoadam06-stack/tg-relay/releases/tag/v1.0.0) lists both downloads and the ZIP checksum. The reporting app is distributed separately.

## How the relay works

Send an already encrypted file from a PC to one Telegram chat. Each PC gets its own upload key. The Cloudflare Worker checks that key and forwards the document using the bot token and destination stored in Cloudflare.

```text
PC with encrypted report  →  HTTPS Worker  →  Telegram bot  →  your chat
```

**Before you send anything:** The app and Worker forward bytes unchanged. Neither encrypts, decrypts, nor checks the file format. Renaming a file to `report.enc` does not encrypt it. Use your existing encryption tool first and keep the decryption key separate. Anyone with an upload key can send arbitrary documents to the chat.

## What you need

- A Telegram account and a private chat or group where the bot can send documents.
- A Cloudflare account and a GitHub account for the deployment flow.
- The separately distributed client for the commands below. The [public repository](https://github.com/adebayoadam06-stack/tg-relay) contains only the Worker. If you have the app binary, open PowerShell in its folder.

Start with one PC and a harmless encrypted test file. You can add PCs later without creating another bot or Worker.

## 1. Create the bot and find the destination

1. In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`, and follow the prompts. Store the returned token in a password manager. Use the token exactly as issued, without a leading `bot`.
2. For a private chat, open your new bot and tap **Start**. For a group, add the bot, allow it to send documents, and send a command addressed to its username, such as `/start@YourBotUsername`.
3. If you already know the destination's numeric ID, skip the lookup. Otherwise, for a new bot, run this in a private PowerShell 7 session. The prompt hides the token. The output lists chat IDs and names only. Avoid pasting the token into a browser URL or shell command.

```powershell
& {
    $secret = Read-Host 'BotFather token' -AsSecureString
    try {
        $token = [Net.NetworkCredential]::new('', $secret).Password.Trim()
        $uri = "https://api.telegram.org/bot$token/getUpdates"
        $updates = Invoke-RestMethod -Uri $uri -MaximumRedirection 0 -ErrorAction Stop
        $updates.result | ForEach-Object { $_.message.chat } |
            Where-Object { $_ } | Sort-Object id -Unique |
            Select-Object id, type, title, username, first_name
    } catch {
        Write-Warning 'Lookup failed. Check the token, connection and webhook settings.'
    } finally {
        $secret.Dispose()
    }
}
```

4. Match the chat name and type, then copy the **id** exactly, including any minus sign. Do not use the bot username or message ID. If the list is empty, send a fresh command in the destination and try again. [Telegram getUpdates](https://core.telegram.org/bots/api#getupdates) cannot run alongside a webhook. For an existing bot, get the ID from its operator or use a dedicated bot.

## 2. Generate your upload key

### One Windows PC

1. Download the [Windows key generator](https://github.com/adebayoadam06-stack/tg-relay/releases/download/v1.0.0/RelaySetup-Windows.zip). In Downloads, right-click the ZIP and choose **Extract All**.
2. Open `RelayKeyGen.exe` in the extracted folder. If you already ran it, use the values you saved. Each run creates a different key.
3. Save both values in your password manager before pressing Enter to close the utility.

| Generator output | Where it goes |
| --- | --- |
| Complete JSON line, including both braces and quotes | Cloudflare secret `RELAY_KEYS` in step 3 |
| Individual 64-character key | App setting `RELAY_AUTH_KEY` in step 4 |

Continue to [step 3](#3-deploy-the-worker). The generator works offline and is unsigned. If Windows blocks it, contact support.

### Multiple PCs or other platforms

For three PCs, run this on one trusted computer in a private terminal.

```powershell
.\app.exe -gen-keys 3
```

Use a count from 1 through 50. On macOS or Linux use `./app -gen-keys 3`. This command works before configuration and exits without sending anything.

| Output | Where it goes |
| --- | --- |
| First line, from the opening `{` to the closing `}` | Paste the entire JSON object into Cloudflare as `RELAY_KEYS`. |
| Line beginning with `pc-1` | Give only the 64-character value after the label to the first PC. |
| Remaining labeled lines | Give each remaining PC its own value. |

Keep a protected copy of the map and record which label belongs to each device. Every run creates fresh values. Replacing the whole map with new output disconnects all PCs using the previous keys. Never paste the output into GitHub, screenshots, support tickets, or build logs.

## 3. Deploy the Worker

1. Click **Deploy to Cloudflare** above. Sign in, connect GitHub if prompted, and choose the account and repository for your deployment.
2. Enter these three **secrets** in the deployment form. The blank `.dev.vars.example` declares the fields. Leave it blank.

| Cloudflare secret | Value |
| --- | --- |
| `BOT_TOKEN` | The token from BotFather. |
| `CHAT_ID` | The numeric destination from step 1. |
| `RELAY_KEYS` | The complete JSON line from step 2, without extra quotes or Markdown fences. |

3. Deploy. If the form skipped the secrets, open **Workers & Pages → your Worker → Settings → Variables and Secrets**. Add each as type **Secret** and deploy the changes. See [Cloudflare's secret settings](https://developers.cloudflare.com/workers/configuration/secrets/).
4. Copy the deployed HTTPS address ending in `.workers.dev`. Use the Worker address itself, without a bot token, key, or `/sendDocument` suffix. The badge URL opens setup and is not the upload endpoint.

Check the URL without sending a file or key.

```powershell
$worker = Read-Host 'Paste your HTTPS Worker URL'
curl.exe -i $worker
```

**Expected result: HTTP 405.** A browser or plain curl request uses GET. The Worker accepts POST only. This checks reachability. The upload test below checks authentication and Telegram delivery.

## 4. Configure each PC

Each PC needs the same `RELAY_URL` and its own `RELAY_AUTH_KEY`. The client reads settings when you run it. There is no settings screen.

### Windows with PowerShell 7

Sign in as the Windows user who will run the app. Paste the whole block into PowerShell. Choose **relay** for the Cloudflare setup above. **Direct** is optional and puts the bot credentials on this PC. The block creates a new file with a unique name each time, so you can test a replacement before retiring the old configuration.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Security
    $mode = Read-Host 'Type relay or direct'
    if ($mode -eq 'relay') {
        $url = (Read-Host 'HTTPS Worker URL').Trim()
        if ($url -notmatch '^https://[^/\s]+\.workers\.dev/?$') {
            throw 'Use the HTTPS workers.dev URL from the dashboard.'
        }
        $secret = Read-Host 'This PC key only, without the label' -AsSecureString
        $key = [Net.NetworkCredential]::new('', $secret).Password.Trim()
        if ($key -cnotmatch '^[a-f0-9]{64}$') { throw 'Check the generated key.' }
        $settings = @{ RELAY_URL = $url; RELAY_AUTH_KEY = $key }
    } elseif ($mode -eq 'direct') {
        $chat = (Read-Host 'Numeric chat ID').Trim()
        if ($chat -notmatch '^-?[1-9][0-9]*$') { throw 'Check the chat ID.' }
        $secret = Read-Host 'BotFather token' -AsSecureString
        $token = [Net.NetworkCredential]::new('', $secret).Password.Trim()
        if (!$token) { throw 'Missing token.' }
        $settings = @{ BOT_TOKEN = $token; CHAT_ID = $chat }
    } else {
        throw 'Choose relay or direct.'
    }
    $secret.Dispose()
    $json = $settings | ConvertTo-Json -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    try {
        $blob = [Security.Cryptography.ProtectedData]::Protect(
            $bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser
        )
        $folder = Join-Path $env:LOCALAPPDATA 'ReportClient'
        [void][IO.Directory]::CreateDirectory($folder)
        $file = Join-Path $folder ("config-{0}.dpapi" -f [guid]::NewGuid())
        [IO.File]::WriteAllBytes($file, $blob)
        $env:REPORT_CONFIG = $file
        Write-Host "Active for this terminal: $file"
    } finally {
        [Array]::Clear($bytes, 0, $bytes.Length)
    }
}
```

Keep this terminal open for step 5. After a successful test, save **only the file path** for future sessions under your Windows account.

```powershell
[Environment]::SetEnvironmentVariable('REPORT_CONFIG', $env:REPORT_CONFIG, 'User')
```

Restart your terminal to pick up the saved setting. Run `Test-Path -LiteralPath $env:REPORT_CONFIG` to check that the file exists. Windows expects a DPAPI-protected file even if individual secret environment variables are set. Create it separately on each PC under the correct account. DPAPI protects the configuration at rest. It does not encrypt the report.

### macOS or Linux

In Bash, use this for a single terminal session. Check the destination before entering the key.

```bash
unset REPORT_CONFIG BOT_TOKEN CHAT_ID
read -r -p 'HTTPS Worker URL: ' RELAY_URL
read -r -s -p 'This PC key: ' RELAY_AUTH_KEY
printf '\n'
export RELAY_URL RELAY_AUTH_KEY
```

For persistent configuration, create a private JSON file outside the project with a trusted editor. Set permissions to `0600` before entering secrets. Use a JSON object with two string fields named `RELAY_URL` and `RELAY_AUTH_KEY`. Set `export REPORT_CONFIG="$HOME/.config/report-client/config.json"` if you used that path. The file takes precedence over environment variables and contains plaintext secrets.

### Optional direct mode

Use this only on a trusted machine that should hold the bot token. On Windows choose `direct` in the setup block. On other systems use `BOT_TOKEN` and `CHAT_ID` as strings in the private file or environment, with `RELAY_URL` and `RELAY_AUTH_KEY` omitted. The client sends directly to Telegram. A failed relay request never switches to direct mode automatically.

## 5. Send one encrypted test report

Encrypt a small, harmless sample with your own report tool. Replace the sample path below with the path to that encrypted output. The app reads only the file you specify.

**Windows**

```powershell
.\app.exe -send-encrypted ".\test-report.enc"
$LASTEXITCODE
```

**macOS or Linux**

```bash
./app -send-encrypted "./test-report.enc"
echo "$?"
```

A successful upload prints no message and exits with code **0**. Code **1** means a configuration, file, or upload failure. Code **2** means invalid command usage or key count.

1. Check the intended Telegram chat for a document named `report.enc`. The client uses that name for every upload.
2. Download it into a separate directory. Compare the ciphertext files, for example with `Get-FileHash -Algorithm SHA256 -Path .\test-report.enc, .\downloaded\report.enc` in PowerShell.
3. Confirm both hashes match and decrypt the downloaded copy with the intended recipient's tool. The bearer key authorizes uploads only. It cannot decrypt reports.

For routine use, repeat just the send command with the new file path. There is no background watcher, automatic retry, or scheduled upload.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `invalid or unavailable report configuration` | Check `REPORT_CONFIG`, the Windows account or Unix file permissions, and the exact field names. Check that the Worker URL uses HTTPS. |
| `cannot read encrypted report` or `empty report` | Check that the file exists, is readable and nonempty, and quote paths containing spaces. |
| HTTP 400 | The Worker needs a multipart file named `document`. A string or raw JSON body will fail. |
| HTTP 401 | Check that the PC key matches a value in the deployed JSON map. A label, the entire map, or malformed JSON will fail. |
| HTTP 405 | Expected for a browser visit. Uploads must use POST. |
| HTTP 500 | Check that all three Worker secrets exist and are nonempty in the deployed environment. |
| HTTP 502 | Check the bot token, signed chat ID, bot permissions and document size. Try a small encrypted sample. Check the chat before retrying to avoid duplicates. |
| Transport error or timeout | Check DNS, connectivity, certificate trust and the deployed address. The client rejects redirects and times out after two minutes. |

These HTTP descriptions apply to the Worker. Direct mode returns Telegram's HTTP status. The client intentionally omits request URLs and response details from errors. When asking for help, share the status and operating system only. Never post headers, tokens, chat IDs, reports, or configuration files.

## Add, replace or revoke a PC

- **Add a PC.** Run `-gen-keys 1` in the app. Copy the generated value into the saved map under a new, unused label. The generator starts at `pc-1` each time. Preserve existing entries. Update the full `RELAY_KEYS` secret, deploy, then configure the new PC.
- **Replace a key.** Generate a fresh value, replace only the affected entry, deploy, and repeat step 4 on that PC. Confirm delivery with a test file. Changing a label alone leaves the old key active.
- **Revoke a lost PC.** Remove its value from every entry and deploy the updated secret. Use `{}` to block every relay key. If the entire map leaked, replace all keys.
- **Replace a bot token.** Revoke it through [BotFather](https://t.me/BotFather), update `BOT_TOKEN` in Cloudflare, and deploy. Reconfigure any direct-mode clients too.

## Worker reference

The Worker accepts a multipart POST with an authorization header using the Bearer scheme and a file field named `document`. It takes the chat ID from its own secret and discards other form fields. It posts to the [Telegram Bot API](https://core.telegram.org/bots/api#senddocument) using `"https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendDocument"`. On success it returns HTTP 200 with the body `OK`.

The Worker does not log requests in application code. Keep tracing disabled and review provider settings separately. The Worker checks authorization and file presence only. Treat incoming files as untrusted.

To run the Worker tests from the Worker repository root with Node.js 22 or newer, run `npm test`. The tests use temporary keys and mock the Telegram request. No live credentials are needed.
