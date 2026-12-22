require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');  


const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());

const cors = require('cors');
const taskRoutes = require('./routes/tasks');

app.use(cors());
app.use('/api/tasks', taskRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

mongoose                                // new
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('Connected to MongoDB');
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });