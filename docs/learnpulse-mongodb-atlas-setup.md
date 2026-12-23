# LearnPulse: Simple MongoDB Atlas Setup

This guide connects the backend to Atlas and imports the provided synthetic CSV. Do not paste database credentials into chat, screenshots, source code, or shared documents.

## 1. Confirm the local demo works first

From PowerShell in the project folder:

```powershell
cd C:\Users\User\group1-edtech-mvp-backend
npm run start:local
```

In a browser, open `http://127.0.0.1:3000/api/v1/risk-data`. A successful response should report `count: 114`. This local mode reads the CSV into the running server and does not require Atlas. It is temporary: stopping the server discards the in-memory data.

Stop the server with `Ctrl+C` before continuing.

## 2. Make sure the Atlas cluster is available

1. Sign in to MongoDB Atlas and open the correct project.
2. Open **Database** (or **Database Deployments**) and confirm the cluster exists and is running. Resume it if Atlas shows it is paused.
3. Select **Connect** and choose **Drivers**. Choose **Node.js** and copy the connection string Atlas provides. Do not invent or manually guess the cluster hostname.

## 3. Add a database user

1. In Atlas, open **Security → Database Access**.
2. Create or edit an application database user. This is separate from your Atlas website sign-in.
3. Grant it **readWrite** on the database the app will use (for example, `learnpulse`).
4. Save the username and password securely. If the password contains reserved URI characters such as `@`, `:`, `/`, `?`, `#`, or `%`, URL-encode the password before putting it in the URI. Never share the completed URI.

## 4. Allow your computer’s IP address

1. In Atlas, open **Security → Network Access**.
2. Add your current public IP address. If your ISP changes your IP, update this entry when connections stop working.
3. Wait until the entry is active.

Avoid `0.0.0.0/0` for normal use; it permits connection attempts from any IP address. Use it only if your team explicitly approves a short-lived diagnostic exception, then remove it immediately.

## 5. Set the connection string in `.env`

Open the project’s `.env` locally. Set `MONGO_URI` to the exact string copied from Atlas. Replace the password placeholder and, if needed, set the database path to `learnpulse` before the `?` query options.

Example shape only — do not copy this as a real connection string:

```text
MONGO_URI=mongodb+srv://<db_user>:<encoded_password>@<exact-atlas-host>/learnpulse?retryWrites=true&w=majority
```

Use the exact hostname from Atlas. If Atlas provides a standard `mongodb://` multi-host string instead, use that complete string unchanged apart from the username/password/database placeholders. Do not mix hosts from different clusters. Keep `.env` private; it should not be committed to Git.

## 6. Check the hostname if you see `ENOTFOUND`

`ENOTFOUND` means the computer could not resolve the hostname; the request did not reach Atlas to check the password. Re-copy the driver URI from the correct cluster and check for leftover `<`/`>` placeholders, misspellings, extra punctuation, or a stale cluster name.

For a standard `mongodb://` URI, take each host from the URI (the host portion after `@` and before the first `/`; a multi-host URI has comma-separated hosts) and test it in PowerShell:

```powershell
Resolve-DnsName <atlas-hostname>
```

For an Atlas `mongodb+srv://` URI, test its cluster host with:

```powershell
Resolve-DnsName -Type SRV _mongodb._tcp.<atlas-hostname>
```

If DNS lookup fails, try another trusted network or ask the network administrator whether DNS filtering is in place. Do not change the Atlas password or open the Atlas IP allowlist to `0.0.0.0/0` to address a DNS resolution failure.

## 7. Check the database connection

In a new PowerShell window:

```powershell
cd C:\Users\User\group1-edtech-mvp-backend
npm run db:check
```

Success should say that MongoDB insert and read-back passed. This check creates a temporary record, reads it back, and removes its temporary collection.

Common failure meanings:

- **`ENOTFOUND`**: hostname or DNS issue; return to Step 6.
- **Cause code `8000` / authentication failure**: confirm the Atlas *database* username/password and the user’s role.
- **`ECONNREFUSED` / timeout**: confirm the cluster is active, your IP is allowed, and your network permits outbound MongoDB connections.
- **TLS/certificate error**: check device date/time, network TLS inspection, and current driver/Node setup.

## 8. Import the CSV into Atlas

Only continue after `npm run db:check` succeeds:

```powershell
npm run csv:import
```

The importer reads `utils\learnpulse_mvp_synthetic_data_all_tracks_v3_2.csv`, validates the synthetic-data marker, unique learner IDs, and expected risk-tier totals, then upserts the rows into `synthetic_learner_risk_records`. Re-running it updates matching learner IDs instead of duplicating them.

To validate the CSV without connecting or writing to Atlas:

```powershell
npm run csv:import -- --dry-run
```

After import, start the normal server with `npm start` and open:

```text
http://127.0.0.1:3000/api/v1/risk-data
```

The endpoint should return the imported records. The dataset is synthetic and should be treated as demo data, not real learner records.

## Official MongoDB references

- [Atlas getting started](https://www.mongodb.com/docs/get-started/)
- [Atlas IP access list](https://www.mongodb.com/docs/atlas/security/ip-access-list/)
- [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/)
- [Node.js driver connection guide](https://www.mongodb.com/docs/drivers/node/current/connect/)

