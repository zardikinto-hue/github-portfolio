const filters = document.querySelectorAll('.filter');
const projects = document.querySelectorAll('.project');
const filterStatus = document.querySelector('#filter-status');
const motionToggle = document.querySelector('#motion-toggle');

filters.forEach((filter) => {
  filter.addEventListener('click', () => {
    const value = filter.dataset.filter;
    filters.forEach((item) => {
      const active = item === filter;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    projects.forEach((project) => {
      const visible = value === 'all' || project.dataset.category.split(' ').includes(value);
      project.classList.toggle('is-hidden', !visible);
    });
    const count = [...projects].filter((project) => !project.classList.contains('is-hidden')).length;
    filterStatus.textContent = `${count} ${count === 1 ? 'project' : 'projects'} shown`;
  });
});

motionToggle.addEventListener('click', () => {
  const paused = document.body.classList.toggle('motion-paused');
  motionToggle.setAttribute('aria-pressed', String(paused));
  motionToggle.textContent = paused ? 'resume motion' : 'pause motion';
});

document.querySelector('#year').textContent = new Date().getFullYear();
