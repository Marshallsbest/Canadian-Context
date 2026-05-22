/**
 * 🇨🇦 CANADIAN CONTEXT - D3.js TIMELINE VISUALIZATION
 */

let timelineData = [];
let activeNodeId = null;

// Sizing
const width = document.getElementById('timelineContainer').clientWidth || 700;
const height = 350;

// Colors matching style.css variables
const colors = {
  Orange: '#F79C1D',
  Red: '#E1261C',
  Blue: '#0D5CA6',
  Green: '#3D9B35'
};

// Create SVG Canvas
const svg = d3.select('#timelineContainer')
  .append('svg')
  .attr('width', width)
  .attr('height', height);

// Draw Base Center Line (The Parliamentary Middle Line)
svg.append('line')
  .attr('class', 'timeline-line')
  .attr('x1', 40)
  .attr('y1', height / 2)
  .attr('x2', width - 40)
  .attr('y2', height / 2)
  .style('stroke-dasharray', '4, 4')
  .style('stroke', '#C8102E')
  .style('stroke-opacity', 0.2);

const gAxis = svg.append('g')
  .attr('class', 'timeline-axis')
  .attr('transform', `translate(0, ${height - 40})`);

// Main rendering function called by app.js
function drawTimeline(data) {
  timelineData = data;
  svg.selectAll('.node-group').remove();
  
  if (!data || data.length === 0) return;

  // 1. Time Scale
  const parseDate = d3.timeParse('%Y-%m-%d');
  const dates = data.map(d => parseDate(d.date));
  
  const minDate = d3.min(dates);
  const maxDate = d3.max(dates);
  // Add 1 month padding to start and end
  const paddingStart = d3.timeMonth.offset(minDate, -1);
  const paddingEnd = d3.timeMonth.offset(maxDate, 1);

  const xScale = d3.scaleTime()
    .domain([paddingStart, paddingEnd])
    .range([80, width - 80]);

  // 2. Render X Axis
  const xAxis = d3.axisBottom(xScale)
    .ticks(5)
    .tickFormat(d3.timeFormat('%B %Y'));

  gAxis.call(xAxis);

  // 3. Map Political Layout coordinates
  // Left: Orange (offset down), Liberal: Red (center), Right: Blue (offset up), Green: Environmental (floating high above center)
  const getPoliticalY = (alignment) => {
    const centerY = height / 2;
    switch (alignment) {
      case 'Orange': return centerY + 60;   // Left-aligned
      case 'Red':    return centerY;        // Center-aligned
      case 'Blue':   return centerY - 60;   // Right-aligned
      case 'Green':  return centerY - 110;  // Green environmental (floating high)
      default:       return centerY;
    }
  };

  // 4. Create Node Groups
  const nodes = svg.selectAll('.node-group')
    .data(data, d => d.id)
    .enter()
    .append('g')
    .attr('class', 'node-group')
    .attr('transform', d => `translate(${xScale(parseDate(d.date))}, ${getPoliticalY(d.alignment)})`)
    .style('cursor', 'pointer');

  // Add Party-colored connection lines to the Center/Parliamentary line
  nodes.append('line')
    .attr('x1', 0)
    .attr('y1', 0)
    .attr('x2', 0)
    .attr('y2', d => {
      const nodeY = getPoliticalY(d.alignment);
      const centerY = height / 2;
      return centerY - nodeY;
    })
    .style('stroke', d => colors[d.alignment])
    .style('stroke-dasharray', '2, 2')
    .style('stroke-width', '1.5px')
    .style('stroke-opacity', 0.6);

  // Outer glowing halo (represents sentiment before vs after)
  // Left side: Before sentiment, Right side: After sentiment
  nodes.append('circle')
    .attr('class', 'sentiment-halo')
    .attr('r', 18)
    .style('fill', 'none')
    .style('stroke-width', '3px')
    .style('stroke', d => {
      // Split display using simple overlay or highlight
      const afterScore = d.sentimentAfter ? d.sentimentAfter.score : 0;
      return afterScore < 0 ? '#EF4444' : '#10B981'; // Green if improved/good, Red if critical
    })
    .style('stroke-opacity', 0.4);

  // Core Node circle
  nodes.append('circle')
    .attr('class', 'timeline-dot')
    .attr('r', 14)
    .style('fill', d => colors[d.alignment])
    .style('stroke', '#FFFFFF')
    .style('stroke-width', '2px')
    .style('filter', 'drop-shadow(0px 2px 5px rgba(0,0,0,0.15))')
    .on('click', (event, d) => {
      activeNodeId = d.id;
      // Highlight selected node
      svg.selectAll('.timeline-dot')
        .style('stroke', '#FFFFFF')
        .style('stroke-width', '2px');
      d3.select(event.currentTarget)
        .style('stroke', '#000000')
        .style('stroke-width', '3px');
      
      // Call global inspector loader
      if (window.loadPolicyDetails) {
        window.loadPolicyDetails(d.id);
      }
    });

  // Short label above the node
  nodes.append('text')
    .attr('text-anchor', 'middle')
    .attr('y', d => d.alignment === 'Green' || d.alignment === 'Blue' ? -25 : 28)
    .style('font-family', 'Outfit, sans-serif')
    .style('font-size', '11px')
    .style('font-weight', '700')
    .style('fill', '#0F172A')
    .text(d => d.billNumber);

  // Short title on hover
  nodes.append('title')
    .text(d => `${d.title} (${d.alignment_label})\nDate: ${d.date}`);

  // 5. Implementing Cursor Tracking (Magnifying Z-Axis Zoom)
  svg.on('mousemove', (event) => {
    const [mx, my] = d3.pointer(event);

    nodes.each(function(d) {
      // Calculate coordinates relative to SVG
      const nodeX = xScale(parseDate(d.date));
      const nodeY = getPoliticalY(d.alignment);
      
      // Calculate Euclidean distance from time cursor
      const dx = mx - nodeX;
      const dy = my - nodeY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      
      // Radial decay formula for Z-axis magnifying effect
      // Max scaling up to radius 30px when cursor is directly on top
      const baseR = 14;
      const maxExtraR = 16;
      const decayConstant = 75; // Area of influence
      const scaleR = baseR + maxExtraR * Math.exp(-dist / decayConstant);

      // Apply transformations to circle elements
      d3.select(this).select('.timeline-dot')
        .transition()
        .duration(50)
        .attr('r', scaleR);

      d3.select(this).select('.sentiment-halo')
        .transition()
        .duration(50)
        .attr('r', scaleR + 4);
    });
  });

  // Restore sizes when mouse leaves SVG
  svg.on('mouseleave', () => {
    nodes.each(function() {
      d3.select(this).select('.timeline-dot')
        .transition()
        .duration(200)
        .attr('r', 14);

      d3.select(this).select('.sentiment-halo')
        .transition()
        .duration(200)
        .attr('r', 18);
    });
  });
}

// Handle resize responsive
window.addEventListener('resize', () => {
  const newWidth = document.getElementById('timelineContainer').clientWidth || 700;
  svg.attr('width', newWidth);
  if (timelineData.length > 0) {
    drawTimeline(timelineData);
  }
});
