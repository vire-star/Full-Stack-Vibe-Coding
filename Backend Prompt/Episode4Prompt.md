Create a complete REST API for a Habit Tracker
using Express.js following REST conventions.

Resources needed: Habits

Create all CRUD endpoints:
GET    /api/habits          - Get all habits
POST   /api/habits          - Create new habit  
GET    /api/habits/:id      - Get one habit
PUT    /api/habits/:id      - Update habit
DELETE /api/habits/:id      - Delete habit

For now use an in-memory array (no database yet).

Each endpoint should:
1. Follow REST conventions strictly
2. Return proper HTTP status codes
3. Return consistent JSON response format:
   { success: true/false, data: {}, message: "" }
4. Handle errors properly
5. Have detailed comments explaining 
   WHY each status code is used

Also show me what the request and 
response looks like for each endpoint.