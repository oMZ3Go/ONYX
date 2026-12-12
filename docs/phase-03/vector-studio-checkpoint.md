# Studio notifications, mobile Preview and vector hoodie

## تسليم 12 ديسمبر 2026

المعاينة المحلية على [الاستوديو العربي](http://127.0.0.1:3143/ar/design-studio) و[الاستوديو الإنجليزي](http://127.0.0.1:3143/en/design-studio). الفرع هو `feat/design-studio-editor` عند `76540b96bd9c938045e8c1f0a8df6882d7b9a61e`. بقيت تعديلات هذه الجولة وأعمال Saved وIndexedDB و‎`.ox` السابقة في شجرة العمل. ظل ملف إعداد Next المحلي محفوظًا.

| المنصة                                    | فحص المشروع وبناء الإنتاج                            | دورة Chromium الكاملة بعمليتي تشغيل |
| ----------------------------------------- | ---------------------------------------------------- | ----------------------------------- |
| Windows 11 Pro                            | نجح التنسيق وESLint وTypeScript و267/267 اختبار وحدة | 497/497 خلال 16:17                  |
| Ubuntu 26.04.1 LTS داخل حاوية Linux محلية | نجحت الفحوص نفسها و267/267 اختبار وحدة               | 497/497 خلال 16:34                  |

استخدمت المنصتان Node 24.22.3 وnpm 11.19.1 وChromium 156.0.8078.4. انتهت الدورتان دون تخطٍّ أو إعادة محاولة. تحققت أداة المقارنة من ملفات التطبيق والاختبارات والأصول في Ubuntu قبل الدورة وبعدها. معرّف بناء المعاينة على Windows هو `K0YSyF0OS0Yjj7yQidw_6` ومعرّف بناء Ubuntu هو `dU9cQ3SkCrcZVqCYi9yLw`. نجحت على Ubuntu خمسة مسارات إضافية في Firefox وخمسة في WebKit. شملت فتح المحرر من ملف مستخدم دائم، واستيراد ملف قديم، واختيار القطعة باللمس، وموضع الإشعار.

في [تصميم الاختبار الأزرق](../spikes/evidence/studio-vector/blue-atelier.ox) صورة اختبار مرفوعة ومقصوصة بحدود الجيب، ونص «مشغل أونيكس» بخط أميري على الجذع، وملصق ملوّن يلتف على الجذع المقابل. أُغلق المتصفح وأُعيد تشغيله بالملف الشخصي نفسه، ثم فُتح التصميم من Saved وصُدّر. في سياق نظيف، حُجبت طلبات ملفات الخطوط والهودي ورسومات الكتالوج. أعاد الاستيراد ترتيب الطبقات وإحداثياتها وأصولها وأقنعتها، وتطابقت بكسلات صور التصدير. عُدّلت العناصر الثلاثة وأُعيد تصديرها. تحتوي النسخة المرفقة على 38 مدخلًا وتحققت بصمات SHA-256 لجميع الملفات الـ37 المدرجة في جدول السلامة.

تُظهر [معاينة الرفع](../spikes/evidence/studio-vector/phone-upload-preview.png) و[الطبقة بعد الإضافة](../spikes/evidence/studio-vector/phone-added-layer.png) و[المقطع القصير](../spikes/evidence/studio-vector/phone-placement.webm) تدفق اللمس على عرض 390 بكسل. توثق [لقطة الوضع الأفقي](../spikes/evidence/studio-vector/phone-landscape-shape.png) مساحة الرسم عند تحرير اللون. وتُظهر [لقطة الوجهين](../spikes/evidence/studio-vector/desktop-blue-uploaded-wrap.webp) امتداد طبقة واحدة، و[لقطة اختيار القلنسوة](../spikes/evidence/studio-vector/desktop-hood-part-picker.webp) حدود الجزء قبل التأكيد. التحقق الهاتفي استخدم محاكاة المتصفح. هندسة V4 معاينة ثنائية الأبعاد بوحدات بكسل التصميم، وتبقى مطابقة إنتاج القماش والطباعة خارج نطاق هذه المعاينة.

## Recovered baseline

The December 12 local review continues in the feature worktree based on `76540b96bd9c938045e8c1f0a8df6882d7b9a61e`. Named IndexedDB designs, recovery drafts, portable archives and the original nine-layer sample are present. The review keeps the same browser origin at port 3143. The owner requests local changes only.

On the retained production build, a 390 × 844 touch reproduction opened Properties from the first Artwork tap, showed no first-tap shape preview and left an unpinned sheet open after adding a shape. The saved-design regression record documents the preceding 476/477 Windows run. Replaying its remaining case reproduced a pause carried into the reverse animation. The test now releases its own animation pause on the real close activation. Its intermediate frame, bitmap allocation count, keyboard reversal, original pixels and portrait end state all passed together on the recovered build.

## Development checkpoints

The blue garment acceptance design passed a real Chromium process restart in an isolated persistent profile. It contained a generated PNG restricted to the pocket, Arabic Amiri text on the torso and a recolored sticker wrapping to the other torso. A second browser context imported the exported package with the installed garment, artwork and font routes denied, reproduced the saved layers and pixels, edited each object and exported again. The earlier photographic sample also opened and exported from the Arabic touch interface.

The fabric at half opacity spans rows 6–879 on Front and 10–873 on Back in both the approved SVGs and the previous photographic originals. Their registered vertical centers are 443 and 442. The editor now uses those centers for snapping and reflection under both registrations. Source material paths, live hit tests, exported masks and independent original-cut pixel probes were checked. Pocket masking preserves the complete isolated element.

The first full Windows pass exposed a recovery notification overlapping the mobile Properties trigger after a desktop-to-phone resize. The notification now follows the shell's committed responsive layout and measures the newly mounted navigation. Both real pointer journeys passed again with the button under its center hit point in English and Arabic. Thumbnail saves rasterize garment vectors at 384 × 192 for the local library. Full-size portable exports retain the original registered dimensions.

- The archive input includes two approved original SVG files with a 1774 × 887 document space. The vector registration has a separate identifier from the previous photographic garment. Old project documents and the old sample retain their original registration.
- Project feedback now uses one workspace notification host. The persistent save indicator stays visible independently. Desktop positioning follows the central workspace, and the compact placement accounts for the upper navigation and visual viewport.

- Mobile Artwork, Sticker and Shape thumbnails now open an editable Preview at the first tap. Image uploads preview after decoding. The library keeps every accepted file in a batch. All five creation tools and the placement inspector use the same insertion result for history, selection and sheet dismissal. Unpinned placement returns the workflow bar and reveals the selection against the settled viewport. A pinned library retains its tab. The text composer paints its draft using the canonical text renderer and offers outline and shadow controls before placement.
- Windows Chromium on the development origin passed 29 focused regressions covering five object types, pin and fullscreen combinations, failed placement and retry, double touch, font proofing, the software-keyboard viewport and 999/1000 px. Eight further checks exercised the multilingual draft with effects, existing-object touch editing, small landscape gallery navigation and a real mobile import/edit/save/export of the earlier portable sample. The production verification and evidence below supersede these intermediate runs once available.
