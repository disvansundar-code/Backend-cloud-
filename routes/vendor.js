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

// GET /products  (products belonging to the logged-in vendor)
router.get('/products', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('vendor_id', user.id);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ products: data });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch vendor products' });
  }
});

// POST /products  (create a new product for the logged-in vendor)
router.post('/products', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { name, description, price, stock, category, image_url } = req.body;

    const { data, error } = await supabase
      .from('products')
      .insert([{
        name,
        description,
        price,
        stock,
        category,
        image_url,
        vendor_id: user.id,
      }])
      .select()
      .single();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ product: data });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create product' });
  }
});

// PUT /products/:id  (update a product only if it belongs to the vendor)
router.put('/products/:id', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await supabase
      .from('products')
      .update(updates)
      .eq('id', id)
      .eq('vendor_id', user.id)
      .select();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Product not found or not owned by vendor' });
    }

    res.json({ product: data[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update product' });
  }
});

// DELETE /products/:id  (delete a product only if it belongs to the vendor)
router.delete('/products/:id', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    const { id } = req.params;

    const { data, error } = await supabase
      .from('products')
      .delete()
      .eq('id', id)
      .eq('vendor_id', user.id)
      .select();

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Product not found or not owned by vendor' });
    }

    res.json({ message: 'Product deleted', product: data[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete product' });
  }
});

// GET /dashboard  (order stats for the logged-in vendor)
router.get('/dashboard', async (req, res) => {
  try {
    const { user, error: authError } = await getUserFromRequest(req);

    if (!user) {
      return res.status(401).json({ error: authError });
    }

    // Get the vendor's product ids
    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id')
      .eq('vendor_id', user.id);

    if (productsError) {
      return res.status(400).json({ error: productsError.message });
    }

    const productIds = products.map((p) => p.id);

    if (productIds.length === 0) {
      return res.json({ totalOrders: 0, totalRevenue: 0, pendingOrders: 0 });
    }

    // Get order_items referencing the vendor's products
    const { data: items, error: itemsError } = await supabase
      .from('order_items')
      .select('order_id, quantity, price')
      .in('product_id', productIds);

    if (itemsError) {
      return res.status(400).json({ error: itemsError.message });
    }

    const orderIds = [...new Set(items.map((i) => i.order_id))];
    const totalRevenue = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

    let pendingOrders = 0;

    if (orderIds.length > 0) {
      const { data: orders, error: ordersError } = await supabase
        .from('orders')
        .select('id, status')
        .in('id', orderIds);

      if (ordersError) {
        return res.status(400).json({ error: ordersError.message });
      }

      pendingOrders = orders.filter((o) => o.status === 'pending').length;
    }

    res.json({
      totalOrders: orderIds.length,
      totalRevenue,
      pendingOrders,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

module.exports = router;
