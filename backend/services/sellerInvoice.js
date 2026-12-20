const PDFDocument = require('pdfkit');

function createSellerInvoice(order, items, seller) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.fontSize(22).text('Skaarvi');
    doc.fontSize(16).text('Seller Order Invoice').moveDown();
    doc.fontSize(10).text(`Seller: ${seller.companyName}`);
    doc.text(`Order: ${order.order_number}`);
    doc.text(`Date: ${new Date(order.created_at).toLocaleDateString('en-IN')}`);
    doc.text(`Payment: ${order.payment_status}`).moveDown();
    let total = 0;
    let payable = 0;
    for (const item of items) {
      total += Number(item.item_total);
      payable += Number(item.manufacturer_amount);
      doc.text(item.product_name);
      doc.text([item.selected_size, item.selected_color].filter(Boolean).join(' / '));
      doc.text(`${item.quantity} x INR ${Number(item.selling_price).toFixed(2)} = INR ${Number(item.item_total).toFixed(2)}`).moveDown(0.5);
    }
    doc.text(`Seller item total: INR ${total.toFixed(2)}`);
    doc.text(`Recorded seller payable: INR ${payable.toFixed(2)}`).moveDown();
    doc.text('Only this seller\'s items are included. This is an order record, not a GST tax invoice. Shipping, discounts and tax are not apportioned or fabricated.');
    doc.end();
  });
}
module.exports = { createSellerInvoice };
