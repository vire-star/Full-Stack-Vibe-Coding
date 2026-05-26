Create a complete cookie-based 
authentication system for Express.js.

Stack: Node.js, Express, MongoDB, Mongoose, 
JWT, bcryptjs, cookie-parser

Include these files:
1. user.model.js
   - name, email, password fields
   - pre-save hook to hash password 
     with bcryptjs
   - comparePassword() instance method

2. auth.controller.js
   - register: create user, set JWT 
     in httpOnly cookie
   - login: verify credentials, set 
     JWT in httpOnly cookie
   - logout: clear the cookie

3. auth.middleware.js
   - Read token from cookie (not header)
   - Verify JWT using JWT_SECRET
   - Attach decoded userId to req.user
   - Return 401 if cookie missing 
     or token invalid

Rules:
- Cookie name: "token"
- Cookie: httpOnly, secure in production
- Token expires: 7 days
- No database query in middleware
- Response format: 
  { success: true, data: {}, message: "" }
- Bilingual error messages 
  (English / Hindi)
- Detailed WHY comments on every 
  important line