const PDFDocument = require("pdfkit");

function createInvoice(order, items) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.fontSize(22).text("Skaarvi Shop");
    doc.fontSize(16).text("Order Invoice").moveDown();
    doc.fontSize(10).text(`Invoice / Order: ${order.order_number}`);
    doc.text(
      `Order date: ${new Date(order.created_at).toLocaleDateString("en-IN")}`,
    );
    doc
      .text(`Payment: ${order.payment_method} / ${order.payment_status}`)
      .moveDown();
    const address =
      typeof order.shipping_address === "string"
        ? JSON.parse(order.shipping_address)
        : order.shipping_address;
    doc.text("Ship to:");
    for (const key of [
      "fullName",
      "mobile",
      "address",
      "city",
      "state",
      "pincode",
    ]) {
      if (address?.[key]) doc.text(String(address[key]));
    }
    doc.moveDown().fontSize(12).text("Items").moveDown(0.5);
    for (const item of items) {
      doc.fontSize(10).text(item.product_name);
      if (item.selected_size || item.selected_color)
        doc.text(
          [item.selected_size, item.selected_color].filter(Boolean).join(" / "),
        );
      doc
        .text(
          `${item.quantity} x INR ${Number(item.selling_price).toFixed(2)} = INR ${Number(item.item_total).toFixed(2)}`,
        )
        .moveDown(0.5);
    }
    doc
      .moveDown()
      .text(`Order subtotal: INR ${Number(order.total_amount).toFixed(2)}`);
    doc.text(`Shipping: INR ${Number(order.shipping_fee).toFixed(2)}`);
    doc.text(`Discount: INR ${Number(order.discount_amount).toFixed(2)}`);
    doc
      .fontSize(12)
      .text(`Order total: INR ${Number(order.final_amount).toFixed(2)}`);
    doc
      .moveDown()
      .fontSize(9)
      .text(
        "Amounts reflect the recorded order. For a seller GST tax invoice, contact customer support.",
      );
    doc.end();
  });
}

function createGstInvoice(invoice) {
  const data = typeof invoice.snapshot === "string" ? JSON.parse(invoice.snapshot) : invoice.snapshot;
  return new Promise((resolve,reject) => {
    const doc = new PDFDocument({ size:"A4",margin:50 });
    const chunks=[];
    doc.on("data",(chunk) => chunks.push(chunk));
    doc.on("error",reject);
    doc.on("end",() => resolve(Buffer.concat(chunks)));
    doc.fontSize(18).text("GST Invoice - supplier authorisation required").moveDown();
    doc.fontSize(10).text(`Invoice: ${invoice.invoice_number}`);
    doc.text(`Date: ${new Date(invoice.created_at).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}`);
    doc.text(`Order: ${data.orderNumber}`).moveDown();
    doc.text(`Supplier: ${data.supplier.legalName}`);
    doc.text(data.supplier.address);
    doc.text(`GSTIN: ${data.supplier.gstin}; state: ${data.supplier.stateCode}`).moveDown();
    doc.text(`Recipient: ${data.buyer.fullName}`);
    doc.text([data.buyer.address,data.buyer.city,data.buyer.state,data.buyer.pincode].filter(Boolean).join(", "));
    doc.text(`Recipient GSTIN: ${data.buyer.gstin || "Unregistered"}`);
    doc.text(`Place of supply / delivery state: ${data.buyer.stateCode}`).moveDown();
    for (const line of data.lines) {
      doc.text(`${line.name} ${line.sku || ""}`);
      doc.text(`HSN/SAC ${line.hsn}; quantity ${line.quantity} ${line.unitCode}; GST ${line.rate}%`);
      doc.text(`Gross INR ${line.gross.toFixed(2)}; discount INR ${line.discount.toFixed(2)}; taxable INR ${line.taxableAmount.toFixed(2)}`);
      doc.text(`CGST ${line.cgst.toFixed(2)}; SGST ${line.sgst.toFixed(2)}; UTGST ${line.utgst.toFixed(2)}; IGST ${line.igst.toFixed(2)}`);
      doc.text(`Line total INR ${line.total.toFixed(2)}`).moveDown(0.5);
    }
    for (const [label,key] of [["Taxable value","taxableAmount"],["CGST","cgst"],["SGST","sgst"],["UTGST","utgst"],["IGST","igst"],["Invoice total","total"]])
      doc.text(`${label}: INR ${data.totals[key].toFixed(2)}`);
    doc.moveDown().text(`Coupon treatment: ${data.couponTreatment}`);
    doc.text("Reverse charge: No");
    doc.text(data.declaration);
    doc.text("Issued using the approved supplier policy. Applicable signature and statutory filing obligations remain with the supplier.");
    doc.end();
  });
}
module.exports = { createInvoice, createGstInvoice };
