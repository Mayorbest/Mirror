document.addEventListener('DOMContentLoaded', () => {
    // Select all elements we want to animate
    const reveals = document.querySelectorAll('.reveal-item');

    // Create a staggered entrance effect
    reveals.forEach((element, index) => {
        setTimeout(() => {
            element.classList.add('active');
        }, 150 * index); // 150ms delay between each element popping up
    });

    // Smooth button interaction logic
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const button = e.target.querySelector('button');
            
            button.innerText = "Accessing Ecosystem...";
            button.style.backgroundColor = "var(--dark-text)";
            button.style.color = "var(--cream-bg)";

            setTimeout(() => {
                button.innerText = "Welcome to Mirror Project";
            }, 1200);
        });
    }
});