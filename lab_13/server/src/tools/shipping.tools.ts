// Product and delivery tools. Every order query is scoped to the logged-in user.
import { tool } from "langchain";
import { z } from "zod";
import { pool } from "../db.js";
import { userIdFrom } from "./user-id.js";

export const searchProducts = tool(
  async ({ query }) => {
    const { rows } = await pool.query(
      `SELECT id, name, price, stock FROM products
       WHERE $1 = '' OR name ILIKE '%' || $1 || '%' OR description ILIKE '%' || $1 || '%'
       ORDER BY name`,
      [query.trim()],
    );
    return JSON.stringify(rows);
  },
  {
    name: "search_products",
    description: "Search the product catalog by keyword. Empty query lists all products. Returns id, name, price, stock.",
    schema: z.object({ query: z.string().describe("Keyword, e.g. 'keyboard'. Use '' for all products.") }),
  },
);

export const getProduct = tool(
  async ({ productId }) => {
    const { rows } = await pool.query(`SELECT * FROM products WHERE id = $1`, [productId]);
    return rows[0] ? JSON.stringify(rows[0]) : "Product not found.";
  },
  {
    name: "get_product",
    description: "Get full details of one product by id.",
    schema: z.object({ productId: z.number().int() }),
  },
);

export const getMyOrders = tool(
  async (_input, config) => {
    const { rows } = await pool.query(
      `SELECT o.id, p.name AS product, o.quantity, o.total, o.status, o.eta, o.created_at
       FROM orders o JOIN products p ON p.id = o.product_id
       WHERE o.user_id = $1 ORDER BY o.created_at DESC`,
      [userIdFrom(config)],
    );
    return JSON.stringify(rows);
  },
  {
    name: "get_my_orders",
    description: "List the current user's orders, newest first, with status and ETA.",
    schema: z.object({}),
  },
);

export const getTracking = tool(
  async ({ orderId }, config) => {
    const { rows } = await pool.query(
      `SELECT o.id, p.name AS product, o.status, o.carrier, o.tracking_number, o.eta
       FROM orders o JOIN products p ON p.id = o.product_id
       WHERE o.id = $1 AND o.user_id = $2`,
      [orderId, userIdFrom(config)],
    );
    return rows[0] ? JSON.stringify(rows[0]) : "No such order for this user.";
  },
  {
    name: "get_tracking",
    description: "Get carrier, tracking number, status and ETA for one of the user's orders.",
    schema: z.object({ orderId: z.number().int() }),
  },
);

export const shippingTools = [searchProducts, getProduct, getMyOrders, getTracking];
