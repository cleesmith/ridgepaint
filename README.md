# Painter

Painter is a browser painting studio. It also creates 6 × 9 inch paperback covers. Open Painter in a WebGPU-capable browser while online and let it finish loading before using it offline. Export a .ridgepaint file to keep an editable copy of your work.

## Create a paperback cover

Choose **Paperback Cover** and enter the final interior PDF page count, or open Painter from the 6 × 9 PDF proof in Writer. The original link fills in only the page count.

1. To reuse your front artwork, choose **Create a paperback cover using your EPUB cover** in Writer. Painter shows the front image and fills in the proof’s page count, title and author.
2. Check the ink and paper. These affect spine width. Adjust **Back and spine** if you prefer a different solid color. The initial color comes from the edges of the front image.
3. Leave **On front** off if the image already has lettering. **On spine** is available from 80 print pages. Painter rounds an odd interior count up to the next even number for printing.
4. Choose **Create cover**. The front image, background and spine lettering are separate layers. Use **Cover → Background** to change the color later. Add your own back text and keep the barcode area clear.
5. Save an editable .ridgepaint copy, then choose **File → Paperback cover PDF (.pdf)** for printing.

## Using Writer offline

The front image must be a 1838 × 2775 px JPEG or PNG. The transfer works offline after both apps are prepared in the same browser profile at `/writer/` and `/ridgepaint/` on the same scheme, hostname and port. For local testing serve both folders together on one localhost or loopback server. The page-count-only link still works across separate ports.

Writer replaces a single pending record in the shared WriterPainter database. The link contains just the page count and a one-time identifier. Painter removes the matching record when it reads it. If the link was already used or replaced, use the page count alone or send the cover again from Writer. Your original EPUB and interior PDF stay in Writer.
