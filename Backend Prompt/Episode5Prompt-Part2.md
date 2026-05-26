Update our Habit Controller to use 
the Mongoose Habit model we just created.

Replace in-memory array with real 
MongoDB operations.

Endpoints:
GET    /api/habits          - User ki sab habits
POST   /api/habits          - Nayi habit banao
GET    /api/habits/:id      - Ek habit
PUT    /api/habits/:id      - Update habit
DELETE /api/habits/:id      - Delete habit
PATCH  /api/habits/:id/complete - Aaj complete karo

Use the markCompleteToday method 
for the complete endpoint.

Add proper error handling.
Add comments explaining each 
MongoDB operation.