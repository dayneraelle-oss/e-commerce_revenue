import os

import uvicorn
from dotenv import load_dotenv

if __name__ == "__main__":
    load_dotenv()
    uvicorn.run("storefront.main:app", host=os.getenv("ERD_HTTP_HOST", "0.0.0.0"), port=int(os.getenv("PORT", "4000")))
