# العربي للمفروشات — الموقع الحي

هذا هو عمل Muse نفسه منقولًا كما هو: الواجهة (`client/src/App.tsx`،
`theme.css`، الصور) ومنطق الإجراءات (`server/src/actions.ts`) منسوخة
حرفيًا من الـ artifact. الذي تغيّر هو طبقة النقل فقط ليعمل مستقلًا:

- `client/src/api.ts` — نفس أسماء الإجراءات وحمولاتها، POST إلى `/actions`
- `server/index.ts` — خادم Node يخدم الواجهة وينفّذ الإجراءات
- `server/src/schema.ts` — نفس الجداول على Postgres (مخطط `mafrushat`
  منفصل، لا يمس جداول الموقع السابق ولا يمسح شيئًا)
- الوسائط المرفوعة تُحفظ في Postgres وتُخدم من `/media/<key>`
- تسجيل جوجل يتحقق في الخادم عبر `GOOGLE_CLIENT_ID`

التشغيل: `npm install && npm run build && DATABASE_URL=... npm start`
النشر: Render (انظر `render.yaml`) + Supabase Postgres.
