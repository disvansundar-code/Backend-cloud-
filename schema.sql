-- Enable UUID generation
create extension if not exists "pgcrypto";

-- =========================
-- Tables
-- =========================

create table products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric not null,
  stock integer not null default 0,
  category text,
  image_url text,
  vendor_id uuid references auth.users(id),
  created_at timestamptz default now()
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  total numeric not null,
  status text default 'pending',
  created_at timestamptz default now()
);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id),
  product_id uuid references products(id),
  quantity integer not null,
  price numeric not null
);

-- =========================
-- Row Level Security
-- =========================

alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

-- Products policies
create policy "Products are viewable by everyone"
  on products for select
  using (true);

create policy "Vendors can insert their own products"
  on products for insert
  with check (vendor_id = auth.uid());

create policy "Vendors can update their own products"
  on products for update
  using (vendor_id = auth.uid());

create policy "Vendors can delete their own products"
  on products for delete
  using (vendor_id = auth.uid());

-- Orders policies
create policy "Users can view their own orders"
  on orders for select
  using (user_id = auth.uid());

create policy "Users can insert their own orders"
  on orders for insert
  with check (user_id = auth.uid());

-- Order items policies
create policy "Users can view items from their own orders"
  on order_items for select
  using (
    exists (
      select 1 from orders
      where orders.id = order_items.order_id
      and orders.user_id = auth.uid()
    )
  );
