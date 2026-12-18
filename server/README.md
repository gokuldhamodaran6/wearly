# Wearly server

Serves the Wearly web app and runs AI try-on: the app sends your photo and a garment photo to this server, the server calls a try-on model, and the re-drawn photo comes back. The provider key never reaches the browser.

## Run it on your computer

1. Install Node.js 18 or newer.
2. In this folder: `sh build.sh` (copies the app from `../app` into `public/`).
3. Test mode, no key needed: `TRYON_PROVIDER=mock node server.js`, then open http://localhost:3000. In test mode "Try on with AI" returns your photo unchanged.
4. Real mode: `PRUNA_KEY=your-key node server.js` (or `FAL_KEY=your-key`).

## Settings (environment variables)

| Name | What it does | Default |
|---|---|---|
| `PRUNA_KEY` | Your Pruna API key. Setting it turns AI try-on on with Pruna P-Image-Try-On, which dresses the whole outfit in one call. | none |
| `PRUNA_TURBO` | `false` for the standard, slower mode. | `true` |
| `FAL_KEY` | Your fal.ai API key, used when no Pruna key is set. | none |
| `FAL_MODEL` | Try-on model id on fal.ai. | `fal-ai/fashn/tryon/v1.6` |
| `FAL_MODE` | `performance`, `balanced` or `quality`. | `balanced` |
| `TRYON_PROVIDER` | `pruna`, `fal`, `mock` (testing) or `none`. | `pruna` when `PRUNA_KEY` is set, else `fal` when `FAL_KEY` is set |
| `GEMINI_KEY` | A Google Gemini API key. Turns on the photo scan on Add, outfit matching and the stylist chat. | none |
| `GEMINI_MODEL` | Gemini model id. | `gemini-flash-latest` |
| `ANTHROPIC_API_KEY` | Used for the same features when no Gemini key is set. | none |
| `AI_DAILY_CAP`, `AI_PER_IP_HOUR` | Limits on AI requests. | 1000, 60 |
| `HIGGSFIELD_KEY_ID`, `HIGGSFIELD_KEY_SECRET` | The two parts of a Higgsfield API key. Setting both turns on "Animate this look" (a short video from one picture). | none |
| `HIGGSFIELD_MODEL` | Image-to-video model path on api.higgsfield.ai. | `wan/v2.6/image-to-video` |
| `HIGGSFIELD_DURATION`, `HIGGSFIELD_RESOLUTION` | Clip length in seconds (5, 10 or 15) and size (`480p`, `720p`, `1080p`). | 5, `720p` |
| `ANIMATE_DAILY_CAP`, `ANIMATE_PER_IP_HOUR` | Limits on videos, a cost guard. | 30, 5 |
| `TRYON_DAILY_CAP` | Most try-on images per day across all users. A cost guard. | 200 |
| `TRYON_PER_IP_HOUR` | Most try-on images per visitor per hour. | 20 |
| `PORT` | Port to listen on. | 3000 |

## Put it online (Render)

1. Put this folder and the `app` folder in a Git repository.
2. On Render: New > Web Service > your repository. Runtime Node, root directory `server`, build command `sh build.sh`, start command `node server.js`.
3. Add `PRUNA_KEY` (or `FAL_KEY`) under Environment. Never put the key in the code.

## Not verified yet

- The Higgsfield call follows their documentation (presigned upload, `POST /wan/v2.6/image-to-video` with `prompt`, `image_url`, `duration`, `resolution`, then polling `status_url` for `video.url`). It was tested only against a local stand-in. Other models take different fields: check the model's page before changing `HIGGSFIELD_MODEL`.

- The Pruna call follows their documentation page for P-Image-Try-On (upload to `/v1/files`, then `POST /v1/predictions` with headers `apikey`, `Model: p-image-try-on`, `Try-Sync: true`). That page does not document the response or the upload reply, so `prunaTryOn` looks for the result image in the usual places. It was tested only against a local stand-in, not the live service.

- The fal.ai request fields (`model_image`, `garment_image`, `category`, `mode`, `garment_photo_type`, `num_samples`) and the queue flow were written from memory of fal's documentation and could not be checked against the live API from the build environment. Test with a real key before launch; all of it is in `falTryOn` in `server.js`.
- With fal, one garment is applied per call, so an outfit of three pieces is three calls and three charges. With Pruna the whole outfit is one call, charged per garment.

## What this server does not do yet

- Accounts and cloud sync: on this hosting the wardrobe is saved in each visitor's own browser.
- The photo scan on Add, stylist chat and outfit matching need `GEMINI_KEY` or `ANTHROPIC_API_KEY`. The Gemini and Anthropic calls were tested only in mock mode, not against the live services.
