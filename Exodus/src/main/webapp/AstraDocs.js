(function () {
    const links = Array.from(document.querySelectorAll('.toc-link[href^="#"]'));
    const sections = links
        .map(link => {
            const id = link.getAttribute('href').slice(1);
            return document.getElementById(id);
        })
        .filter(Boolean);

    function onScroll() {
        const scrollPos = window.scrollY + 120;
        let activeId = null;

        for (let i = 0; i < sections.length; i++) {
            const sec = sections[i];
            if (sec.offsetTop <= scrollPos) {
                activeId = sec.id;
            }
        }

        links.forEach(link => {
            const href = link.getAttribute('href').slice(1);
            link.classList.toggle('active', href === activeId);
        });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
})();

