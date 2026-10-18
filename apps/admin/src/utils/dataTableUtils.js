export const sortDataTable = (item, sortedCol, sortDirection, list) => {
  let newSortDirection;

  // Check to see if this column was the last column to be sorted
  if (item === sortedCol) {
    // Check to see if sortDirection is ascending
    const isAscending = sortDirection === "ascending";
    // Toggle sort direction
    newSortDirection = !isAscending ? "ascending" : "descending";
  } else {
    newSortDirection = "ascending";
  }

  // Sort the rows
  const sortedList = [...list].sort((a, b) => {
    if (!a.hasOwnProperty(item) || !b.hasOwnProperty(item)) {
      // Property doesn't exist on either object
      return 0;
    }

    const letA =
      typeof a[item] === "string" ? a[item].toUpperCase() : a[item];

    const letB =
      typeof b[item] === "string" ? b[item].toUpperCase() : b[item];

    const comparison = letA > letB ? 1 : letA < letB ? -1 : 0;

    return newSortDirection === "descending" ? comparison * -1 : comparison;
  });

  return {
    sortedList,
    sortedCol: item,
    sortDirection: newSortDirection
  }
};