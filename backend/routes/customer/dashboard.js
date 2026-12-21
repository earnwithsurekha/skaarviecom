const express = require("express");
const { randomUUID } = require("node:crypto");
const { QueryTypes } = require("sequelize");
const sequelize = require("../../config/database");
const { authMiddleware, adminOnly } = require("../../middleware/auth");
const { createInvoice } = require("../../services/customerInvoice");

const router = express.Router();
const adminRouter = express.Router();
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const parseAddress = (address) =>
  typeof address === "string" ? JSON.parse(address) : address;
const failed = (res, error, message) => {
  console.error(message, error);
  return res.status(500).json({ status: "error", message });
};
router.use(authMiddleware, async (req, res, next) => {
  try {
    const [customer] = await sequelize.query(
      "SELECT id FROM customers WHERE user_id = :userId",
      {
        replacements: { userId: req.user.id || req.user.userId },
        type: QueryTypes.SELECT,
      },
    );
    if (!customer)
      return res
        .status(403)
        .json({ status: "error", message: "Customer account required" });
    req.customerId = customer.id;
    next();
  } catch (error) {
    return failed(res, error, "Unable to verify customer account");
  }
});

router.get("/addresses", async (req, res) => {
  try {
    const addresses = await sequelize.query(
      "SELECT id, label, address FROM customer_addresses WHERE customer_id = :customerId ORDER BY created_at DESC, id",
      {
        replacements: { customerId: req.customerId },
        type: QueryTypes.SELECT,
      },
    );
    return res.json({
      status: "success",
      data: {
        addresses: addresses.map((row) => ({
          ...row,
          address: parseAddress(row.address),
        })),
      },
    });
  } catch (error) {
    return failed(res, error, "Unable to load saved addresses");
  }
});

const saveAddress = async (req, res) => {
  const { label, address } = req.body || {};
  const fields = [
    "fullName",
    "mobile",
    "email",
    "address",
    "city",
    "state",
    "pincode",
  ];
  if (
    typeof label !== "string" ||
    !label.trim() ||
    label.length > 50 ||
    !address ||
    fields.some(
      (key) =>
        typeof address[key] !== "string" ||
        !address[key].trim() ||
        address[key].length > 250,
    ) ||
    !/^\d{10}$/.test(address.mobile) ||
    !/^[1-9]\d{5}$/.test(address.pincode) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.email) ||
    (req.params.id && !uuid.test(req.params.id))
  ) {
    return res
      .status(400)
      .json({
        status: "error",
        message:
          "Enter a label, complete address, valid email, mobile and PIN code.",
      });
  }
  try {
    const id = req.params.id || randomUUID();
    const values = {
      id,
      customerId: req.customerId,
      label: label.trim(),
      address: JSON.stringify(
        Object.fromEntries(fields.map((key) => [key, address[key].trim()])),
      ),
    };
    if (req.params.id) {
      const [existing] = await sequelize.query(
        "SELECT id FROM customer_addresses WHERE id = :id AND customer_id = :customerId",
        { replacements: values, type: QueryTypes.SELECT },
      );
      if (!existing)
        return res
          .status(404)
          .json({ status: "error", message: "Address not found" });
      await sequelize.query(
        "UPDATE customer_addresses SET label = :label, address = :address WHERE id = :id AND customer_id = :customerId",
        { replacements: values },
      );
    } else {
      await sequelize.query(
        "INSERT INTO customer_addresses (id, customer_id, label, address) VALUES (:id, :customerId, :label, :address)",
        { replacements: values },
      );
    }
    return res
      .status(req.params.id ? 200 : 201)
      .json({ status: "success", data: { id } });
  } catch (error) {
    return failed(res, error, "Unable to save address");
  }
};
router.post("/addresses", saveAddress);
router.put("/addresses/:id", saveAddress);
router.delete("/addresses/:id", async (req, res) => {
  if (!uuid.test(req.params.id))
    return res
      .status(400)
      .json({ status: "error", message: "Invalid address" });
  try {
    const replacements = { id: req.params.id, customerId: req.customerId };
    const [existing] = await sequelize.query(
      "SELECT id FROM customer_addresses WHERE id = :id AND customer_id = :customerId",
      { replacements, type: QueryTypes.SELECT },
    );
    if (!existing)
      return res
        .status(404)
        .json({ status: "error", message: "Address not found" });
    await sequelize.query(
      "DELETE FROM customer_addresses WHERE id = :id AND customer_id = :customerId",
      { replacements },
    );
    return res.json({ status: "success" });
  } catch (error) {
    return failed(res, error, "Unable to delete address");
  }
});

router.get("/refunds", async (req, res) => {
  try {
    const refunds = await sequelize.query(
      `SELECT id, order_number, order_status, payment_status, refund_status, refund_amount
      FROM orders WHERE customer_id = :customerId AND (refund_status IS NOT NULL OR payment_status = 'refunded')
      ORDER BY updated_at DESC, id`,
      { replacements: { customerId: req.customerId }, type: QueryTypes.SELECT },
    );
    return res.json({ status: "success", data: { refunds } });
  } catch (error) {
    return failed(res, error, "Unable to load refund status");
  }
});

router.get("/orders/:id/invoice", async (req, res) => {
  if (!uuid.test(req.params.id))
    return res.status(400).json({ status: "error", message: "Invalid order" });
  try {
    const [order] = await sequelize.query(
      `SELECT order_number, created_at, shipping_address, payment_method,
      payment_status, total_amount, shipping_fee, discount_amount, final_amount FROM orders
      WHERE id = :id AND customer_id = :customerId`,
      {
        replacements: { id: req.params.id, customerId: req.customerId },
        type: QueryTypes.SELECT,
      },
    );
    if (!order)
      return res
        .status(404)
        .json({ status: "error", message: "Order not found" });
    const items = await sequelize.query(
      `SELECT product_name, quantity, selling_price, item_total, selected_size, selected_color
      FROM order_items WHERE order_id = :id ORDER BY id`,
      { replacements: { id: req.params.id }, type: QueryTypes.SELECT },
    );
    const pdf = await createInvoice(order, items);
    res.set("Cache-Control", "private, no-store");
    res.type("application/pdf");
    res.set(
      "Content-Disposition",
      `attachment; filename="skaarvi-invoice-${req.params.id}.pdf"`,
    );
    return res.send(pdf);
  } catch (error) {
    return failed(res, error, "Unable to generate invoice");
  }
});

router.get("/replacements", async (req, res) => {
  try {
    const replacements = await sequelize.query(
      `SELECT r.id, r.order_id, o.order_number, r.reason, r.status, r.admin_notes, r.created_at
      FROM customer_replacements r JOIN orders o ON o.id = r.order_id
      WHERE r.customer_id = :customerId ORDER BY r.created_at DESC, r.id`,
      {
        replacements: { customerId: req.customerId },
        type: QueryTypes.SELECT,
      },
    );
    return res.json({ status: "success", data: { replacements } });
  } catch (error) {
    return failed(res, error, "Unable to load replacement requests");
  }
});

router.post("/orders/:id/replacement", async (req, res) => {
  const { reason } = req.body || {};
  if (
    !uuid.test(req.params.id) ||
    typeof reason !== "string" ||
    reason.trim().length < 20 ||
    reason.length > 1000
  ) {
    return res
      .status(400)
      .json({
        status: "error",
        message: "Enter a replacement reason of 20 to 1000 characters.",
      });
  }
  let transaction;
  try {
    transaction = await sequelize.transaction();
    const values = { orderId: req.params.id, customerId: req.customerId };
    const [order] = await sequelize.query(
      `SELECT id, order_status, return_status,
      DATEDIFF(NOW(), delivered_at) AS days FROM orders
      WHERE id = :orderId AND customer_id = :customerId FOR UPDATE`,
      { replacements: values, type: QueryTypes.SELECT, transaction },
    );
    if (
      !order ||
      order.order_status !== "delivered" ||
      order.days === null ||
      order.days < 0 ||
      order.days > 7 ||
      (order.return_status && order.return_status !== "rejected")
    ) {
      await transaction.rollback();
      return res
        .status(order ? 409 : 404)
        .json({
          status: "error",
          message: order
            ? "Replacement requires delivery within seven days and no active return request."
            : "Order not found",
        });
    }
    await sequelize.query(
      `INSERT INTO customer_replacements (id, order_id, customer_id, reason)
      VALUES (:id, :orderId, :customerId, :reason)`,
      {
        replacements: { ...values, id: randomUUID(), reason: reason.trim() },
        transaction,
      },
    );
    await transaction.commit();
    return res
      .status(201)
      .json({
        status: "success",
        message: "Replacement submitted for admin approval.",
      });
  } catch (error) {
    if (transaction && !transaction.finished) await transaction.rollback();
    if (error.name === "SequelizeUniqueConstraintError")
      return res
        .status(409)
        .json({
          status: "error",
          message: "A replacement has already been requested for this order.",
        });
    return failed(res, error, "Unable to request replacement");
  }
});

adminRouter.use(authMiddleware, adminOnly);
adminRouter.get("/", async (req, res) => {
  const page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
    return res.status(400).json({ status: "error", message: "Invalid page" });
  try {
    const requests = await sequelize.query(
      `SELECT r.id, r.order_id, o.order_number, r.reason, r.status, r.admin_notes, r.created_at
      FROM customer_replacements r JOIN orders o ON o.id = r.order_id
      ORDER BY r.created_at DESC, r.id LIMIT 21 OFFSET :offset`,
      {
        replacements: { offset: (page - 1) * 20 },
        type: QueryTypes.SELECT,
      },
    );
    return res.json({
      status: "success",
      data: { requests: requests.slice(0, 20), hasMore: requests.length > 20 },
    });
  } catch (error) {
    return failed(res, error, "Unable to load replacement requests");
  }
});
adminRouter.patch("/:id", async (req, res) => {
  const { status, notes = "" } = req.body || {};
  if (
    !uuid.test(req.params.id) ||
    !["approved", "rejected"].includes(status) ||
    typeof notes !== "string" ||
    notes.length > 1000
  ) {
    return res
      .status(400)
      .json({ status: "error", message: "Invalid replacement decision" });
  }
  try {
    const [, affected] = await sequelize.query(
      `UPDATE customer_replacements SET status = :status, admin_notes = :notes
      WHERE id = :id AND status = 'pending'`,
      {
        replacements: { id: req.params.id, status, notes },
        type: QueryTypes.UPDATE,
      },
    );
    if (!affected)
      return res
        .status(409)
        .json({
          status: "error",
          message: "Request not found or already processed",
        });
    return res.json({
      status: "success",
      message:
        "Replacement decision saved. Arrange approved exchanges through customer support.",
    });
  } catch (error) {
    return failed(res, error, "Unable to update replacement");
  }
});

module.exports = { router, adminRouter };
