# Painter

Painter is a browser painting studio. It also creates 6 × 9 inch paperback covers. Open Painter in a WebGPU-capable browser while online and let it finish loading before using it offline. Export a .ridgepaint file to keep an editable copy of your work.

## Create a paperback cover

Choose **Paperback Cover** and enter the final interior PDF page count, or open Painter from the 6 × 9 PDF proof in Writer. The original link fills in only the page count.

1. To reuse your front artwork, choose **Create a paperback cover using your EPUB cover** in Writer. Painter shows the front image and fills in the proof’s page count, title and author.
2. Check the ink and paper. These affect spine width. Adjust **Back and spine** if you prefer a different solid color. The initial color comes from the edges of the front image.
3. Leave **On front** off if the image already has lettering. **On spine** is available from 80 print pages. Painter rounds an odd interior count up to the next even number for printing.
4. If you saved a paperback blurb on Writer’s Title Page, edit or clear the copy in **Back cover blurb**. Painter wraps paragraphs and fits the text inside the print guides above the barcode, using 18 pt EB Garamond down to 10 pt. If the text still needs more room, shorten it or remove blank lines. Your Authors EPUB keeps the original.
5. Choose **Create cover**. The front image, background, spine lettering and **Back text** are separate layers. Select **Back text** to edit the blurb or add your own. Use **Cover → Background** to change the color later. Check the contrast and barcode area after editing.
6. Save an editable .ridgepaint copy, then choose **File → Paperback cover PDF (.pdf)** for printing.

## Using Writer offline

The front image must be a 1838 × 2775 px JPEG or PNG. The transfer works offline after both apps are prepared in the same browser profile at `/writer/` and `/ridgepaint/` on the same scheme, hostname and port. For local testing serve both folders together on one localhost or loopback server. The page-count-only link still works across separate ports.

Writer replaces a single pending record in the shared WriterPainter database. The link contains just the page count and a one-time identifier. Painter removes the matching record when it reads it. If the link was already used or replaced, use the page count alone or send the cover again from Writer. Your original EPUB and interior PDF stay in Writer.
