jest.mock("../../config/database", () => ({
  query: jest.fn(),
  transaction: jest.fn(),
}));
jest.mock("../../middleware/auth", () => ({
  authMiddleware: (req, res, next) => {
    if (!req.headers.authorization)
      return res.status(401).json({ status: "error" });
    req.user = { id: "user-1" };
    next();
  },
  adminOnly: (req, res, next) =>
    req.headers.authorization === "Bearer admin"
      ? next()
      : res.status(403).json({ status: "error" }),
}));

const express = require("express");
const request = require("supertest");
const database = require("../../config/database");
const { router, adminRouter } = require("./dashboard");
const app = express();
app.use(express.json());
app.use("/customer", router);
app.use("/admin/replacements", adminRouter);
const id = "11111111-1111-4111-8111-111111111111";
const address = {
  fullName: "Test Customer",
  mobile: "9876543210",
  email: "test@example.com",
  address: "Test street",
  city: "Hyderabad",
  state: "Telangana",
  pincode: "500001",
};
let transaction;
beforeEach(() => {
  jest.clearAllMocks();
  transaction = { commit: jest.fn(), rollback: jest.fn() };
  database.transaction.mockResolvedValue(transaction);
  database.query.mockResolvedValue([]);
});
const customer = () =>
  database.query.mockResolvedValueOnce([{ id: "customer-1" }]);

test("requires authentication and a customer account", async () => {
  expect((await request(app).get("/customer/addresses")).status).toBe(401);
  expect(
    (
      await request(app)
        .get("/customer/addresses")
        .set("Authorization", "Bearer user")
    ).status,
  ).toBe(403);
});

test("loads saved addresses only for the current customer", async () => {
  customer();
  database.query.mockResolvedValueOnce([
    { id, label: "Home", address: JSON.stringify(address) },
  ]);
  const response = await request(app)
    .get("/customer/addresses")
    .set("Authorization", "Bearer user");
  expect(response.body.data.addresses[0].address).toEqual(address);
  expect(database.query.mock.calls[1][1].replacements.customerId).toBe(
    "customer-1",
  );
  expect(database.query.mock.calls[1][0]).toContain(
    "WHERE customer_id = :customerId",
  );
});

test.each(["PUT", "DELETE"])(
  "%s rejects another customer address",
  async (method) => {
    customer();
    database.query.mockResolvedValueOnce([]);
    const response = await request(app)
      [method.toLowerCase()](`/customer/addresses/${id}`)
      .set("Authorization", "Bearer user")
      .send({ label: "Home", address });
    expect(response.status).toBe(404);
    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[1][0]).toContain(
      "id = :id AND customer_id = :customerId",
    );
  },
);

test("validates saved address fields before writing", async () => {
  customer();
  const response = await request(app)
    .post("/customer/addresses")
    .set("Authorization", "Bearer user")
    .send({ label: "Home", address: { ...address, pincode: "123" } });
  expect(response.status).toBe(400);
  expect(database.query).toHaveBeenCalledTimes(1);
});

test("persists only the supported address fields", async () => {
  customer();
  database.query.mockResolvedValueOnce([]);
  const response = await request(app)
    .post("/customer/addresses")
    .set("Authorization", "Bearer user")
    .send({ label: "Home", address: { ...address, customerId: "other" } });
  expect(response.status).toBe(201);
  expect(
    JSON.parse(database.query.mock.calls[1][1].replacements.address),
  ).toEqual(address);
});

test("returns an actual PDF containing customer order totals", async () => {
  customer();
  database.query.mockResolvedValueOnce([
    {
      order_number: "TEST-1",
      created_at: "2026-12-20",
      shipping_address: address,
      payment_method: "cod",
      payment_status: "pending",
      total_amount: 100,
      shipping_fee: 20,
      discount_amount: 0,
      final_amount: 120,
    },
  ]);
  database.query.mockResolvedValueOnce([
    {
      product_name: "Test product",
      quantity: 1,
      selling_price: 100,
      item_total: 100,
    },
  ]);
  const response = await request(app)
    .get(`/customer/orders/${id}/invoice`)
    .set("Authorization", "Bearer user");
  expect(response.status).toBe(200);
  expect(response.headers["content-type"]).toContain("application/pdf");
  expect(response.headers["content-disposition"]).toContain(".pdf");
  expect(response.body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(database.query.mock.calls[1][0]).toContain(
    "customer_id = :customerId",
  );
});

test("does not generate invoices for another customer order", async () => {
  customer();
  database.query.mockResolvedValueOnce([]);
  const response = await request(app)
    .get(`/customer/orders/${id}/invoice`)
    .set("Authorization", "Bearer user");
  expect(response.status).toBe(404);
  expect(database.query).toHaveBeenCalledTimes(2);
});

test.each([
  { order_status: "shipped", days: 0 },
  { order_status: "delivered", days: 8 },
  { order_status: "delivered", days: null },
  { order_status: "delivered", days: -1 },
  { order_status: "delivered", days: 1, return_status: "pending" },
])("rejects an ineligible replacement: %o", async (order) => {
  customer();
  database.query.mockResolvedValueOnce([order]);
  const response = await request(app)
    .post(`/customer/orders/${id}/replacement`)
    .set("Authorization", "Bearer user")
    .send({ reason: "The product arrived damaged and needs replacement." });
  expect(response.status).toBe(409);
  expect(transaction.rollback).toHaveBeenCalled();
  expect(transaction.commit).not.toHaveBeenCalled();
});

test("accepts the seventh day and locks the owned order before requesting replacement", async () => {
  customer();
  database.query
    .mockResolvedValueOnce([
      { id, order_status: "delivered", days: 7, return_status: null },
    ])
    .mockResolvedValueOnce([]);
  const response = await request(app)
    .post(`/customer/orders/${id}/replacement`)
    .set("Authorization", "Bearer user")
    .send({ reason: "The product arrived damaged and needs replacement." });
  expect(response.status).toBe(201);
  expect(database.query.mock.calls[1][0]).toContain(
    "customer_id = :customerId FOR UPDATE",
  );
  expect(transaction.commit).toHaveBeenCalled();
});

test("duplicate replacements are explicit conflicts", async () => {
  customer();
  database.query.mockResolvedValueOnce([
    { id, order_status: "delivered", days: 1 },
  ]);
  database.query.mockRejectedValueOnce(
    Object.assign(new Error("duplicate"), {
      name: "SequelizeUniqueConstraintError",
    }),
  );
  const response = await request(app)
    .post(`/customer/orders/${id}/replacement`)
    .set("Authorization", "Bearer user")
    .send({ reason: "The product arrived damaged and needs replacement." });
  expect(response.status).toBe(409);
  expect(transaction.rollback).toHaveBeenCalled();
});

test("only administrators can decide pending replacements, without altering inventory or refunds", async () => {
  expect(
    (
      await request(app)
        .patch(`/admin/replacements/${id}`)
        .set("Authorization", "Bearer user")
        .send({ status: "approved" })
    ).status,
  ).toBe(403);
  database.query.mockResolvedValueOnce([null, 1]);
  const response = await request(app)
    .patch(`/admin/replacements/${id}`)
    .set("Authorization", "Bearer admin")
    .send({ status: "approved", notes: "Support will arrange an exchange" });
  expect(response.status).toBe(200);
  expect(database.query).toHaveBeenCalledTimes(1);
  expect(database.query.mock.calls[0][0]).toContain("status = 'pending'");
  expect(database.query.mock.calls[0][0]).not.toMatch(/refund|stock_quantity/);
});

test("refund status is scoped to the customer and is not inferred from return approval", async () => {
  customer();
  database.query.mockResolvedValueOnce([
    { id, refund_status: "pending", refund_amount: 100 },
  ]);
  const response = await request(app)
    .get("/customer/refunds")
    .set("Authorization", "Bearer user");
  expect(response.body.data.refunds[0].refund_status).toBe("pending");
  expect(database.query.mock.calls[1][0]).toContain(
    "customer_id = :customerId",
  );
  expect(database.query.mock.calls[1][0]).not.toContain("return_status");
});
