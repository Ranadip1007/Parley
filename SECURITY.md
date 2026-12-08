# Security Guidelines for Parley

## 🔐 Environment Variables Protection

### ✅ Already Secured

Your project is already configured to protect sensitive credentials:

1. **`.gitignore` Files**: All `.env` files are listed in `.gitignore` (root, backend, and frontend), along with keys, certificates and credential files
2. **`.env.example` Templates**: Provided in both backend and frontend folders
3. **No Credentials in Examples**: Example files contain only placeholders
4. **Pre-commit guard** ([`.githooks/pre-commit`](.githooks/pre-commit)): blocks any commit that contains an `.env` file, a private key, a real value from `backend/.env`, or a credential-shaped string (database URL with password, API token). It still works if a file is forced past `.gitignore` with `git add -f`. Running `npm install` in the project root turns it on (`git config core.hooksPath .githooks`).
5. **Pre-push scan**: `npm run check:security` runs [`scripts/check-security.ps1`](scripts/check-security.ps1)

### 📋 Files That Are Protected

#### Backend (`backend/.env`)
- `MONGODB_URI` - Your MongoDB connection string with username/password
- `JWT_SECRET` - Secret key for access tokens
- `JWT_REFRESH_SECRET` - Secret key for refresh tokens

- `TURN_USERNAME`, `TURN_CREDENTIAL` - Relay server credentials (optional)

#### Frontend (`frontend/.env`)
- `REACT_APP_API_URL` - Backend API URL
- `REACT_APP_SOCKET_URL` - Socket.IO server URL

> **Frontend values are public.** Every `REACT_APP_*` variable is compiled into the JavaScript that visitors download. A `.env` file keeps it out of Git, not out of the browser. Any API key, password, token or signing secret (database, cloud, email, payment, webhook, OAuth) belongs in `backend/.env`, and the browser should reach those services through your backend.

### 🧱 What the application enforces

- The server refuses to start without `MONGODB_URI`, `JWT_SECRET` and `JWT_REFRESH_SECRET`; in production the JWT secrets must be at least 32 characters.
- Passwords are hashed with bcrypt; refresh tokens are stored only as SHA-256 hashes and can be revoked by signing out.
- Sign-in and registration are rate limited and do not reveal whether a username exists.
- API requests are accepted from `ALLOWED_ORIGINS` only.
- Meeting identity and host permissions come from the verified token, never from what the browser claims.
- TURN credentials are sent only to people admitted to a meeting.

### 🚨 What Gets Committed to GitHub

✅ **SAFE to commit:**
- `backend/.env.example` (template with placeholders)
- `frontend/.env.example` (template with placeholders)
- `backend/.gitignore` (ignore rules)
- `frontend/.gitignore` (ignore rules)
- `.gitignore` (root ignore rules)

❌ **NEVER committed:**
- `backend/.env` (contains real credentials)
- `frontend/.env` (contains real URLs/keys)
- Any file matching `*.env` pattern
- `credentials.*`, `secrets.*`, `*.pem`, `*.key` files

### 🔍 Verify Before Pushing to GitHub

Run these commands to check what will be committed:

```bash
# Check if .env files are tracked
git status

# Should NOT see any .env files listed
# If you see .env files, they're being tracked!

# Verify .gitignore is working
git check-ignore backend/.env frontend/.env

# Should output the file paths - means they're ignored ✓

# See what will be committed
git add .
git status

# Review carefully - no .env files should appear
```

### 🛡️ Additional Security Measures

#### 1. Check Git History
If you've already committed `.env` files, they're in Git history:

```bash
# Search for .env files in history
git log --all --full-history -- "*/.env"

# If found, you need to remove from history
git filter-branch --force --index-filter \
  "git rm --cached --ignore-unmatch backend/.env frontend/.env" \
  --prune-empty --tag-name-filter cat -- --all
```

#### 2. Rotate Compromised Credentials
If credentials were pushed to GitHub:
- ✅ Change MongoDB password immediately
- ✅ Generate new JWT secrets
- ✅ Update `.env` files with new values
- ✅ Restart backend server

#### 3. Environment Variables Best Practices

**Generate Strong Secrets:**
```bash
# For JWT secrets, use strong random strings
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

**MongoDB Connection String Format:**
```
mongodb+srv://username:password@cluster.mongodb.net/database?retryWrites=true
```
- Replace `username` with your MongoDB username
- Replace `password` with your MongoDB password
- Replace `cluster` with your cluster name
- Replace `database` with your database name

### 📝 Setup for New Developers

When sharing the project, new developers should:

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   ```

2. **Create backend `.env`:**
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env with actual credentials
   ```

3. **Create frontend `.env`:**
   ```bash
   cd frontend
   cp .env.example .env
   # Edit .env with actual values
   ```

4. **Never commit `.env` files**

### 🔒 MongoDB Atlas Security

If using MongoDB Atlas:
1. Use **Database Access** to create users with strong passwords
2. Use **Network Access** to whitelist IP addresses
3. Enable **2FA** on your MongoDB Atlas account
4. Regularly rotate database passwords

### 🚀 Deployment Security

When deploying to production:

**Heroku:**
```bash
heroku config:set MONGODB_URI="your_uri_here"
heroku config:set JWT_SECRET="your_secret_here"
```

**Vercel/Netlify (Frontend):**
- Add environment variables in dashboard
- Use `REACT_APP_` prefix for React variables

**Railway/Render (Backend):**
- Add environment variables in dashboard
- Use same variable names as in `.env.example`

### ✅ Security Checklist

Before pushing to GitHub, verify:

- [ ] `.env` files are in `.gitignore`
- [ ] `.env.example` files have no real credentials
- [ ] `git status` shows no `.env` files
- [ ] MongoDB password is strong (16+ characters)
- [ ] JWT secrets are random (64+ characters hex)
- [ ] CORS origins are specific (not `*` in production)
- [ ] MongoDB Network Access is configured
- [ ] No hardcoded credentials in source code

### 🆘 Emergency: Credentials Leaked

If you accidentally pushed credentials to GitHub:

1. **Immediately:**
   - Change MongoDB password in MongoDB Atlas
   - Generate new JWT secrets
   - Update local `.env` files

2. **Clean Git History:**
   ```bash
   # Remove from Git history
   git filter-branch --force --index-filter \
     "git rm --cached --ignore-unmatch **/.env" \
     --prune-empty --tag-name-filter cat -- --all
   
   # Force push (WARNING: dangerous)
   git push origin --force --all
   ```

3. **If Repository is Public:**
   - Consider deleting and recreating the repository
   - GitHub caches even deleted commits

### 📞 Support

If you need help with security:
- MongoDB Atlas Support: https://support.mongodb.com/
- GitHub Security: https://docs.github.com/en/code-security

---

**Remember:** Never commit sensitive data. When in doubt, don't push!
