import unittest

from app.core.image_urls import normalize_image_url


class ImageUrlNormalizationTests(unittest.TestCase):
    def test_drive_file_share_links_become_direct_urls(self) -> None:
        expected = "https://lh3.googleusercontent.com/d/1CEUcCdZSAAH2qoM3FEnPQiH8qt8nQD0-"
        self.assertEqual(
            normalize_image_url(
                "https://drive.google.com/file/d/1CEUcCdZSAAH2qoM3FEnPQiH8qt8nQD0-/view?usp=sharing"
            ),
            expected,
        )
        self.assertEqual(
            normalize_image_url("https://drive.google.com/open?id=1CEUcCdZSAAH2qoM3FEnPQiH8qt8nQD0-"),
            expected,
        )
        self.assertEqual(
            normalize_image_url(
                "https://drive.google.com/uc?export=download&id=1CEUcCdZSAAH2qoM3FEnPQiH8qt8nQD0-"
            ),
            expected,
        )

    def test_regular_urls_are_untouched(self) -> None:
        for url in (
            "https://images.unsplash.com/photo.jpg",
            "/images/marketplace/food.webp",
            None,
            "",
        ):
            self.assertEqual(normalize_image_url(url), url)


if __name__ == "__main__":
    unittest.main()
