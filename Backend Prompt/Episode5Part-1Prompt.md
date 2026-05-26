Create a complete Mongoose Schema for a 
Habit Tracker app.

Habit should have these fields:
- title (string, required, max 100 chars)
- description (string, optional)
- frequency (enum: daily/weekly, default daily)
- targetDays (array of strings, 
  like ['monday', 'wednesday'])
- streak (number, default 0)
- longestStreak (number, default 0)
- completedDates (array of dates)
- isActive (boolean, default true)
- userId (reference to User model)
- createdAt, updatedAt (timestamps)

Add:
1. Proper validation with helpful 
   error messages in Hindi/English
2. A virtual field for 
   "isCompletedToday"
3. A method to mark habit as 
   complete for today
4. Index on userId for fast queries
5. Detailed comments on each field
   explaining WHY it exists

Make it production ready.