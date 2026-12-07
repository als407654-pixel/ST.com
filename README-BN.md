# ST.com — প্রথম পূর্ণাঙ্গ MVP ZIP

এটি ST.com-এর প্রথম চালানোর মতো Full-stack MVP ভিত্তি। এতে আছে:
- Responsive dark purple landing page
- Register / Login (session-based)
- User dashboard
- ZIP upload, validation, extract এবং publish
- Published website list ও delete
- Developer Biodata section (Sakib ও Arish)
- Wildcard subdomain routing-এর প্রাথমিক ব্যবস্থা

## গুরুত্বপূর্ণ সীমাবদ্ধতা
এটি production-ready Netlify replacement নয়। প্রথম সংস্করণে প্রকাশিত সাইট `/published/site-name/` ঠিকানায় খোলে। `site-name.st.com` সাবডোমেইন চালাতে wildcard DNS এবং reverse proxy/hosting configuration লাগবে। Production-এ চালুর আগে HTTPS, secure session secret, backup, malware scanning, upload quotas, email verification, password reset, admin/moderation, logging এবং server hardening যোগ করতে হবে।

## চালানোর নিয়ম
1. Node.js 20 বা নতুন সংস্করণ ইনস্টল করুন।
2. এই ফোল্ডারে terminal খুলুন।
3. `.env.example` কপি করে `.env` বানান।
4. `.env`-এ `SESSION_SECRET`-এ দীর্ঘ random secret দিন এবং `BASE_DOMAIN`-এ আপনার ডোমেইন দিন।
5. `npm install`
6. `npm start`
7. ব্রাউজারে `http://localhost:3000` খুলুন।

## ZIP ফাইলের শর্ত
ZIP-এর একেবারে মূল স্তরে `index.html` থাকতে হবে। অর্থাৎ ZIP খুললে সরাসরি `index.html` দেখা যাবে; ভেতরে আরেকটি parent folder-এর মধ্যে থাকলে এই MVP সেটি গ্রহণ করবে না। Upload limit `.env`-এর `MAX_UPLOAD_MB` দিয়ে নিয়ন্ত্রণ করা যায়। ZIP extract-এর পর সর্বোচ্চ 100 MB content রাখা যাবে।

## Hosting সম্পর্কে
শুধু static hosting (যেমন Netlify-তে সাধারণ ZIP deploy) দিয়ে এই backend চলবে না। Node.js server চালাতে পারে এমন VPS বা Node hosting লাগবে। `data/` ফোল্ডার persistent storage-এ রাখতে হবে; server redeploy-এ এটি মুছে গেলে user accounts ও uploaded websites হারাতে পারে।

## সাবডোমেইন
ডোমেইনের DNS-এ `A` বা `CNAME` wildcard record (`*.yourdomain.com`) সেট করে সেটিকে server/proxy-তে পাঠাতে হবে। HTTPS wildcard certificate-ও লাগবে। তারপর Nginx/Caddy reverse proxy দিয়ে Node app-এ request পাঠাতে হবে। এই কাজ hosting provider অনুযায়ী আলাদা হবে।

## Developer Biodata
Sakib-এর আসল ছবি এই সংস্করণে যোগ করা হয়নি; ছবিটি আবার project asset হিসেবে যুক্ত করার পর `public/index.html`-এ avatar section update করতে হবে। Arish-এর avatar আপাতত CSS illustration হিসেবে রাখা হয়েছে।
