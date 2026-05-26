Create a production-ready Express.js server 
for a habit tracker backend app.

Requirements:
1. Use our existing folder structure 
   (src/routes, src/controllers, etc.)
2. Setup these middlewares in correct order:
   - Morgan for logging
   - Express JSON parser
   - CORS with proper config
   - Helmet for security
3. Create a health check route GET /health
4. Create proper error handling middleware
5. Use dotenv for PORT config
6. Add graceful shutdown handling

Add detailed comments explaining:
- WHY each middleware is in that specific order
- What happens if order is changed
- What each middleware does in simple terms

Make it beginner friendly but production ready.