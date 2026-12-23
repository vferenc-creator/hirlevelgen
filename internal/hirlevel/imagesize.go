package hirlevel

import (
	"context"
	"html"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

// A klasszikus Outlook (Word-motor) a „height” nélküli képet az eredeti magasságával rajzolja, vagyis
// függőlegesen megnyújtja. A sablonok ezért számszerű magasságot adnak meg a javasolt képarányhoz; a
// SizeImages ezt a kép valódi arányához igazítja. A többi levelezőben a style-ban álló height:auto
// érvényes, ott a levél nem változik.

type imageSize struct{ w, h int }

var (
	imageSizesMu sync.Mutex
	imageSizes   = map[string]imageSize{} // teljes webcím → a kép mérete (képpont)
)

func rememberImageSize(url string, w, h int) {
	if w <= 0 || h <= 0 {
		return
	}
	imageSizesMu.Lock()
	defer imageSizesMu.Unlock()
	if len(imageSizes) > 5000 {
		imageSizes = map[string]imageSize{}
	}
	imageSizes[url] = imageSize{w, h}
}

func imageSizeOf(url string) (imageSize, bool) {
	imageSizesMu.Lock()
	defer imageSizesMu.Unlock()
	s, ok := imageSizes[url]
	return s, ok
}

// LoadImageSizes a levél még ismeretlen méretű, változó arányú képeit méri meg. Ha egy kép nem érhető el,
// nem hiba: a sablon javasolt aránya marad (az elérhetetlen képet a képellenőrzés jelzi).
func LoadImageSizes(ctx context.Context, targets []ImageTarget) {
	var list []ImageTarget
	for _, t := range targets {
		if _, ok := imageSizeOf(t.URL); !ok && (t.Kind == "cover" || t.Kind == "news" || t.Kind == "product") {
			list = append(list, t)
		}
	}
	if len(list) > 0 {
		CheckImages(ctx, list)
	}
}

var (
	imgTagRe    = regexp.MustCompile(`<img\b[^>]*>`)
	imgSrcRe    = regexp.MustCompile(`\ssrc="([^"]*)"`)
	imgWidthRe  = regexp.MustCompile(`\swidth="(\d+)"`)
	imgHeightRe = regexp.MustCompile(`\sheight="\d+"`)
	imgMaxHRe   = regexp.MustCompile(`max-height:(\d+)px`)
)

// SizeImages a kész levél height:auto stílusú képeinek height attribútumát a kép valódi arányához igazítja.
func SizeImages(doc string) string {
	return imgTagRe.ReplaceAllStringFunc(doc, func(tag string) string {
		if !strings.Contains(tag, "height:auto") {
			return tag
		}
		src, width := imgSrcRe.FindStringSubmatch(tag), imgWidthRe.FindStringSubmatch(tag)
		if src == nil || width == nil {
			return tag
		}
		size, ok := imageSizeOf(html.UnescapeString(src[1]))
		if !ok {
			return tag
		}
		w, _ := strconv.Atoi(width[1])
		h := int(math.Max(1, math.Round(float64(w)*float64(size.h)/float64(size.w))))
		if m := imgMaxHRe.FindStringSubmatch(tag); m != nil {
			if limit, _ := strconv.Atoi(m[1]); h > limit {
				h = limit // a többi levelező is eddig engedi
			}
		}
		attr := ` height="` + strconv.Itoa(h) + `"`
		if imgHeightRe.MatchString(tag) {
			return imgHeightRe.ReplaceAllString(tag, attr)
		}
		return strings.Replace(tag, width[0], width[0]+attr, 1)
	})
}
