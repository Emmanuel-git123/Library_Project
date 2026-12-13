# 07 Deploy and rewrite the README

**Blocked by:** 06

- Deploy the frontend to Vercel, the API to Render (free tier), and the database to MongoDB Atlas. Set the S3 bucket's CORS to allow the frontend origin.
- Set every environment variable on each platform from the `.env.example` files.
- Rewrite the README: what ethesis@nitt is, the roles, screenshots, the architecture, how to run it locally, and links to the ADRs.
- Note in the README that Render's free tier sleeps after about 15 minutes idle, so the first request after a pause is slow.
