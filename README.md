# Golf vs Holes

A standalone browser mini-golf game built with HTML, CSS, and vanilla JavaScript. The player drags from the ball to choose a shot angle, then the ball rolls, bounces off walls, avoids obstacles, and tries to reach the cup.

## Features

- Canvas-based mini-golf course
- Drag-to-aim shot controls
- Power and angle readouts
- Wall bounce and reflection behavior
- Sand and water hazards
- Multiple course layouts
- Local best-score tracking
- Responsive UI for desktop and mobile

## Project Structure

```text
GolfVsHoles/
├── index.html
├── styles.css
├── script.js
├── README.md
└── .gitignore
```

## Run Locally

This project does not need a build step.

If using XAMPP, place the folder under `htdocs` and open:

```text
http://localhost/GithubProject/GolfVsHoles/
```

You can also open `index.html` directly in a browser.

## Controls

- Drag from the golf ball to aim.
- Release to shoot.
- Use `Reset Ball` to return the ball to the tee.
- Use `New Hole` to load another course.
- Toggle `Shot guide` to show or hide the predicted path.
- Adjust `Friction` to change how quickly the ball slows down.

## Development Notes

- Game rendering is handled in `script.js` using the HTML canvas.
- Styling and responsive layout are handled in `styles.css`.
- There are no external JavaScript dependencies.
- Google Fonts is loaded from the HTML page.

## Verification

To check JavaScript syntax:

```bash
node --check script.js
```
