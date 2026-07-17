const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');

// POST /register
router.post('/register', async (req, res) => {
  try {
    const { email, password } = req.body;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ user: data.user });
  } catch (err) {
    res.status(500).json({ error: 'Something went wrong during registration' });
  }
});

// POST /login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ session: data.session, token: data.session ? data.session.access_token : null });
  } catch (err) {
    res.status(500).json({ error: 'Something went wrong during login' });
  }
});

// POST /logout
router.post('/logout', async (req, res) => {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Something went wrong during logout' });
  }
});

module.exports = router;
