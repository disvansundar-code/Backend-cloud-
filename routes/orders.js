const express = require('express');
const router = express.Router();
const supabase = require('../supabaseClient');

// Helper: resolve the logged-in user from the Authorization header
async function getUserFromRequest(req) {
  const authHeader = req.headers['authorization'] || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return { user: null, error: 'Missing authorization token' };
  }

  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) {
    return { user: null, error: 'Invalid or expired token' };
  }

  return { user: data.user, error: null };
}

// POST /  (create a new order)
router.post('/', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { items, total } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Order must include at least one item' });
    }

    // Create the order
    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert([{ user_id: user.id, total, status: 'pending' }])
      .select()
      .single();

    if (orderError) {
      return res.status(400).json({ error: orderError.message });
    }

    // Decrement stock for each item, only where stock >= quantity, to prevent overselling
    const stockFailures = [];
    const orderItemsToInsert = [];

    for (const item of items) {
      const { product_id, quantity, price } = item;

      const { data: product, error: productError } = await supabase
        .from('products')
        .select('stock')
        .eq('id', product_id)
        .single();

      if (productError || !product) {
        stockFailures.push({ product_id, reason: 'Product not found' });
        continue;
      }

      if (product.stock < quantity) {
        stockFailures.push({ product_id, reason: 'Insufficient stock' });
        continue;
      }

      const { data: updated, error: stockError } = await supabase
        .from('products')
        .update({ stock: product.stock - quantity })
        .eq('id', product_id)
        .gte('stock', quantity)
        .select();

      if (stockError || !updated || updated.length === 0) {
        stockFailures.push({ product_id, reason: 'Stock update failed (possibly oversold)' });
        continue;
      }

      orderItemsToInsert.push({
        order_id: order.id,
        product_id,
        quantity,
        price,
      });
    }

    if (stockFailures.length > 0) {
      // Roll back the order since not all items could be fulfilled
      await supabase.from('orders').delete().eq('id', order.id);
      return res.status(409).json({ error: 'Order could not be completed', details: stockFailures });
    }

    const { data: insertedItems, error: itemsError } = await supabase
      .from('order_items')
      .insert(orderItemsToInsert)
      .select();

    if (itemsError) {
      await supabase.from('orders').delete().eq('id', order.id);
      return res.status(400).json({ error: itemsError.message });
    }

    res.json({ order, items: insertedItems });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// GET /my  (orders for the logged-in user)
router.get('/my', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ orders: data });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

module.exports = router;
