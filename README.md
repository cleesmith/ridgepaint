# Painter

Painter is a browser painting studio. It also creates standalone EPUB cover images and 6 × 9 inch paperback covers. Open Painter in a WebGPU-capable browser while online and let it finish loading before using it offline. Export a .ridgepaint file to keep an editable copy of your work.

## Start a canvas

When Painter opens, choose a **Canvas type**. You can also start a new canvas from **File → New canvas** or **Surface → New canvas**.

- **Letter** opens a landscape sheet measuring 11 × 8.5 inches (3300 × 2550 px at 300 DPI).
- **Custom Size** lets you enter the width and height in pixels and a resolution of at least 300 DPI. Check the print size as you adjust the numbers.
- **EPUB Cover** creates a cover at **1838 × 2775 px, 300 DPI**.
- **Paperback Cover** opens the 6 × 9 cover settings. On wide screens, the artwork, print size, lettering and back cover blurb appear side by side. Smaller screens use fewer columns.

Choose **Create** to use your settings. At startup, **×**, **Cancel** or **Escape** opens a blank Letter canvas. If you already have a canvas open, these actions return you to it without changing your work.

Letter and Custom Size also offer **Import Image**, **Open .ridgepaint** and **About Painter & Help**. Import Image starts a canvas from a PNG or JPEG. To add an image to an existing painting, use **File → Import as Layer**. The File menu also offers Open .ridgepaint, Export and, in supported browsers, Share.

## Create an EPUB cover

Choose **EPUB Cover**. The default surface is **Plain**. Enter any title, author or subtitle you want, or leave the fields blank. Click **Create** to start on **Cover image**.

- Paint directly, or use **Cover → Image** to place a PNG or JPEG at least 1838 × 2775 px. Larger pictures fill the cover proportionally. Drag the preview to adjust the crop. Choose **Cover → Background** for a solid color.
- The title, subtitle and author each have an editable layer. Blank text layers start hidden. In **Layers**, click **… → Add text** on an empty text layer or **… → Edit text** to change existing lettering.
- Click the eye beside **Cover template** to toggle the dashed lettering guide. It never appears in exported images.
- Choose **File → Export** to save a high-quality JPEG (.jpg). You can reuse the JPEG in Painter’s 6 × 9 paperback layout without resizing it. Painter checks that the JPEG is under 50 MB. Choose **Editable painting (.ridgepaint)** to keep the layers. This preset works independently of Writer.

## Create a paperback cover

Choose **Paperback Cover** and enter the final interior PDF page count, or open Painter from the 6 × 9 PDF proof in Writer. The original link fills in only the page count. The **Using a cover from Writer** instructions appear below the settings and stay visible without an extra click.

1. To reuse your front artwork, choose **Create a paperback cover using your EPUB cover** in Writer. Painter shows the front image and fills in the proof’s page count, title and author.
   If the saved Title Page has a publisher logo, Painter shows it under **Cover artwork**. Leave **Spine image** checked to add it on a separate layer at the foot of the spine. Painter centers the whole logo in a transparent 192 × 160 px frame, preserving its proportions. On narrow spines the frame scales down to fit between the guides. If there is no room, Painter disables the checkbox and tells you why. After creating the cover, use **Cover → Spine image** to replace or remove the logo, or **Transform** to adjust it. The original stays in Writer.
2. Under **Print size**, check **PDF page count** and **KDP ink and paper**. Painter recalculates print pages, spine width and full cover dimensions as you make changes. Under **Cover artwork**, **Painting surface** defaults to **Plain** for new paperback covers. With a cover from Writer, the selector sits directly below **Back and spine**, where you can change the sampled color. Choosing a different texture leaves the print size unchanged.
3. Leave **On front** off if the image already has the title and author. **Front subtitle** fills in separately from Writer’s Title Page, including line breaks. Edit it or clear it if it’s already on the artwork. Any subtitle you keep appears on its own editable **Front subtitle text** layer. Changes here leave the book in Writer untouched. **On spine** is available from 80 print pages. Painter rounds an odd interior count up to the next even number for printing.
4. Type an optional **Back cover blurb**, or edit or clear the copy from Writer’s Title Page. Painter wraps paragraphs and fits the text inside the print guides above the barcode, using 18 pt EB Garamond down to 10 pt. If the text still needs more room, shorten it or remove blank lines. Your Authors EPUB keeps the original.
5. Choose **Create**. The front image, background, spine lettering and **Back text** are separate layers. Use **Cover → Front** to place artwork, select **Back text** to edit the blurb and use **Cover → Background** to change the color. Check the contrast and barcode area after editing.
6. Save an editable .ridgepaint copy, then choose **File → Paperback cover PDF (.pdf)** for printing.

## Using Writer offline

The front image must be a 1838 × 2775 px JPEG or PNG. The transfer works offline after both apps are prepared in the same browser profile at `/writer/` and `/ridgepaint/` on the same scheme, hostname and port. For local testing serve both folders together on one localhost or loopback server. The page-count-only link still works across separate ports.

Writer replaces a single pending record in the shared WriterPainter database. The link contains just the page count and a one-time identifier. Painter removes the matching record when it reads it. If the link was already used or replaced, use the page count alone or send the cover again from Writer. Your original EPUB and interior PDF stay in Writer.
